import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { SampleJob } from '@arena/shared';

export class SandboxInfrastructureError extends Error {}

export const OUTPUT_LIMIT = 64 * 1024;
export const MAX_ARTIFACT_BYTES = 8 * 1024 * 1024;
export type SandboxPhase = 'compile' | 'run' | 'compile_artifact' | 'run_artifact';
export interface ProcessResult { code: number; stdout: string; stderr: string; timeout: boolean; limited: boolean }
export function dockerArgs(name: string, image: string) {
  if (!/^(sha256:[a-f0-9]{64}|[a-z0-9./:_-]+@sha256:[a-f0-9]{64})$/.test(image)) throw new Error('JUDGE_IMAGE must be an immutable local image ID or digest.');
  return ['run', '--name', name, '--pull=never', '--network=none', '--read-only',
    '--user=65534:65534', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=64',
    '--cpus=1', '--memory=256m', '--memory-swap=256m', '--ulimit=cpu=12:12', '--ulimit=nofile=128:128',
    '--ulimit=fsize=16777216:16777216', '--tmpfs=/work:rw,exec,nosuid,nodev,size=64m,mode=1777',
    '--tmpfs=/tmp:rw,exec,nosuid,nodev,size=16m,mode=1777', '--workdir=/work', '--log-driver=none',
    '--env=HOME=/tmp', '--env=PYTHONDONTWRITEBYTECODE=1', '--env=NODE_OPTIONS=', '-i', image];
}

export function command(args: string[], input = '', wallMs = 20000, outputLimit = OUTPUT_LIMIT): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout: Buffer[] = [], stderr: Buffer[] = [];
    let bytes = 0, timeout = false, limited = false;
    const timer = setTimeout(() => { timeout = true; child.kill('SIGKILL'); }, wallMs);
    function collect(target: Buffer[], data: Buffer) {
      const room = Math.max(0, outputLimit - bytes);
      target.push(data.subarray(0, room));
      bytes += data.length;
      if (bytes > outputLimit) { limited = true; child.kill('SIGKILL'); }
    }
    child.stdout.on('data', (data: Buffer) => collect(stdout, data));
    child.stderr.on('data', (data: Buffer) => collect(stderr, data));
    child.stdin.on('error', () => {});
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8'), timeout, limited });
    });
    child.stdin.end(input);
  });
}

export async function preflight(image: string) {
  dockerArgs('arena-preflight', image);
  const result = await command(['info', '--format', '{{json .}}']);
  if (result.code || result.limited || result.timeout) throw new Error('Docker is unavailable.');
  const info = JSON.parse(result.stdout);
  if (info.OSType !== 'linux' || info.CgroupVersion !== '2' || !info.MemoryLimit || !info.PidsLimit ||
      !info.SecurityOptions?.some((s: string) => s.includes('seccomp'))) {
    throw new Error('Docker requires a Linux engine with cgroup v2 resource limits and seccomp.');
  }
  const inspect = await command(['image', 'inspect', image, '--format', '{{json .Config.Entrypoint}}']);
  if (inspect.code || inspect.stdout.trim() !== '["python3","/opt/arena/bootstrap.py"]') throw new Error('Build the arena sandbox image first.');
  const protocol = await command(['image', 'inspect', image, '--format', '{{index .Config.Labels "arena.sandbox.protocol"}}']);
  if (protocol.code || protocol.stdout.trim() !== '2') throw new Error('Rebuild the sandbox image for compile-once protocol 2.');
}

async function removeContainer(name: string) {
  const removed = await command(['rm', '--force', name]);
  if (removed.timeout || (removed.code && !removed.stderr.includes('No such container'))) {
    throw new SandboxInfrastructureError('Sandbox cleanup failed. Stop the worker and inspect its containers.');
  }
}

async function watchdog(name: string) {
  // Independent of this worker's event loop and lifetime. Participant code never runs here.
  const helper = spawn(process.execPath, ['-e',
    "setTimeout(() => { const p = require('node:child_process').spawn('docker', ['rm', '--force', process.argv[1]], {stdio:'ignore'}); const t=setTimeout(()=>p.kill('SIGKILL'),20000); p.on('close',()=>clearTimeout(t)); }, 25000)",
    name], { detached: true, stdio: 'ignore', windowsHide: true });
  await new Promise<void>((resolve, reject) => { helper.once('spawn', resolve); helper.once('error', reject); });
  helper.unref();
  return helper;
}

export async function sandbox(image: string, job: SampleJob, phase: SandboxPhase, input = '', artifact?: string) {
  const name = 'arena-sample-' + randomUUID();
  const guard = await watchdog(name);
  const began = Date.now();
  let commandElapsedMs = 0;
  let timeoutDiagnostic: Promise<ProcessResult | null> | undefined;
  try {
    const result = await command(dockerArgs(name, image), JSON.stringify({
      runtime: job.runtime, entryFile: job.entryFile, files: job.request.files, phase, input, artifact,
    }), 20000, phase === 'compile_artifact' ? Math.ceil(MAX_ARTIFACT_BYTES * 4 / 3) + OUTPUT_LIMIT + 1024 : OUTPUT_LIMIT);
    commandElapsedMs = Date.now() - began;
    if (result.timeout) {
      // Read state concurrently with cleanup so diagnostics do not delay the kill.
      timeoutDiagnostic = command(['inspect', '--format', '{{json .State}}', name], '', 2000).catch(() => null);
    }
    if (result.code === 125 || result.code === 126 || result.code === 127) {
      const inspected = await command(['inspect', '--format', '{{.State.Error}}', name]);
      if (inspected.code || inspected.stdout.trim()) throw new SandboxInfrastructureError('Sandbox infrastructure failed.');
    }
    return result;
  } catch (error) {
    if (error instanceof SandboxInfrastructureError) throw error;
    throw new SandboxInfrastructureError('The sandbox could not start.');
  } finally {
    // Killing a Docker CLI alone does not kill the container. Always remove it before releasing capacity.
    try {
      await removeContainer(name);
    } finally {
      if (timeoutDiagnostic) {
        const inspected = await timeoutDiagnostic;
        let state: { Running?: boolean; StartedAt?: string; FinishedAt?: string; OOMKilled?: boolean; ExitCode?: number } | undefined;
        try { if (inspected && !inspected.code) state = JSON.parse(inspected.stdout); } catch { /* Cleanup can win the state-read race. */ }
        console.error(JSON.stringify({
          event: 'execution_sandbox_timeout', executionId: job.executionId, phase, runtime: job.runtime,
          commandElapsedMs, elapsedMs: Date.now() - began, running: state?.Running, containerStartedAt: state?.StartedAt,
          containerFinishedAt: state?.FinishedAt, oomKilled: state?.OOMKilled, exitCode: state?.ExitCode,
        }));
      }
    }
    guard.kill();
  }
}
