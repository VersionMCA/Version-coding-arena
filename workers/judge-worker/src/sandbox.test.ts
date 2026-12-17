import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sampleJobSchema, type SampleJob } from '@arena/shared';
import { dockerArgs, preflight, sandbox, type ProcessResult } from './sandbox';
import { evaluate, normalizedOutput } from './evaluate';

const image = 'sha256:' + 'a'.repeat(64);
const job: SampleJob = { executionId: randomUUID(), participantId: 'p', runtime: 'python', entryFile: 'main.py',
  request: { challengeId: 'c', mode: 'sample', files: [{ path: 'main.py', content: 'print(input())' }] },
  samples: [{ id: 's', name: 'Echo', input: 'hello', expectedOutput: 'hello' }] };
const output = (stdout = 'hello\n', extra: Partial<ProcessResult> = {}): ProcessResult =>
  ({ code: 0, stdout, stderr: '', timeout: false, limited: false, ...extra });

describe('sandbox boundary', () => {
  it('uses isolation and resource limits without mounting host files', () => {
    const args = dockerArgs('test', image);
    for (const flag of ['--network=none', '--read-only', '--user=65534:65534', '--cap-drop=ALL',
      '--security-opt=no-new-privileges', '--pids-limit=64', '--cpus=1', '--memory=256m', '--memory-swap=256m',
      '--ulimit=cpu=12:12', '--ulimit=nofile=128:128', '--ulimit=fsize=16777216:16777216', '--log-driver=none']) expect(args).toContain(flag);
    expect(args.some(a => a.includes('mount') || a.includes('volume') || a.includes('socket') || a.includes('privileged'))).toBe(false);
    expect(() => dockerArgs('test', 'arbitrary:latest')).toThrow('immutable');
  });
  it('rejects traversal, duplicate paths and excessive UTF-8 data before execution', () => {
    for (const files of [
      [{ path: '../secret', content: '' }],
      [{ path: 'x.py', content: '' }, { path: 'X.py', content: '' }],
      [{ path: 'x.py', content: 'é'.repeat(140000) }],
    ]) expect(sampleJobSchema.safeParse({ ...job, request: { ...job.request, files } }).success).toBe(false);
  });
  it('compares public output outside the sandbox and reports actual failures', async () => {
    expect(normalizedOutput(' hi\r\n')).toBe(' hi');
    const passed = await evaluate(job, image, async () => output());
    expect(passed.source).toBe('live');
    expect(passed.tests[0]?.status).toBe('passed');
    const failed = await evaluate(job, image, async (_i, _j, phase) => output(phase === 'run' ? 'different' : ''));
    expect(failed.tests[0]?.status).toBe('failed');
  });
  it('reports compile failure without executing tests', async () => {
    let calls = 0;
    const result = await evaluate(job, image, async () => { calls++; return output('', { code: 65, stderr: 'syntax error' }); });
    expect(calls).toBe(1);
    expect(result.status).toBe('compile_error');
    expect(result.tests).toEqual([]);
  });
  it('reports timeout and output overflow as errors', async () => {
    for (const outcome of [output('', { timeout: true }), output('', { limited: true })]) {
      const result = await evaluate(job, image, async (_i, _j, phase) => phase === 'compile' ? output('') : outcome);
      expect(result.tests[0]?.status).toBe(outcome.timeout ? 'timeout' : 'error');
    }
  });
});

it.skipIf(!process.env.JUDGE_IMAGE)('live Linux sandbox: Python, Node, C++, timeout, output bound, network and filesystem isolation', async () => {
  const liveImage = process.env.JUDGE_IMAGE!;
  await preflight(liveImage);
  for (const [runtime, path, content] of [
    ['python', 'main.py', 'print(input())'],
    ['javascript', 'main.js', "process.stdin.pipe(process.stdout)"],
    ['cpp', 'main.cpp', '#include <iostream>\n#include "helper.h"\nint main(){std::cout << greeting();}'],
  ] as const) {
    const files: Array<{ path: string; content: string }> = [{ path, content }];
    if (runtime === 'cpp') files.push({ path: 'helper.h', content: 'const char* greeting(){return "hello";}' });
    const live = { ...job, runtime, entryFile: path, request: { ...job.request, files } };
    expect((await evaluate(live, liveImage)).tests[0]?.status).toBe('passed');
  }
  const py = (code: string) => ({ ...job, request: { ...job.request, files: [{ path: 'main.py', content: code }] } });
  const locked = await sandbox(liveImage, py("import os,socket\nassert os.getuid()!=0\nassert not os.path.exists('/var/run/docker.sock')\ntry:\n open('/escape','w')\n raise Exception('root writable')\nexcept OSError: pass\ns=socket.socket()\ntry:\n s.connect(('1.1.1.1',53))\n raise Exception('network enabled')\nexcept OSError: pass\nprint('locked')"), 'run');
  expect(locked.stdout.trim()).toBe('locked');
  const loop = await sandbox(liveImage, py('while True: pass'), 'run');
  expect(loop.timeout || loop.code !== 0).toBe(true);
  const flooded = await sandbox(liveImage, py("while True: print('x'*10000)"), 'run');
  expect(flooded.limited).toBe(true);
  const memory = await sandbox(liveImage, py("x=bytearray(1024*1024*1024)"), 'run');
  expect(memory.code).not.toBe(0);
  const limits = await sandbox(liveImage, py("from pathlib import Path; print(Path('/sys/fs/cgroup/pids.max').read_text().strip()); print(Path('/sys/fs/cgroup/memory.max').read_text().strip())"), 'run');
  expect(limits.stdout.trim().split(/\s+/)).toEqual(['64', '268435456']);
  const pids = await sandbox(liveImage, py("import subprocess\nchildren=[]\ntry:\n for _ in range(100): children.append(subprocess.Popen(['sleep','10']))\nexcept OSError: print('pid_limited')\nfinally:\n for child in children: child.kill(); child.wait()"), 'run');
  expect(pids.stdout.trim()).toBe('pid_limited');
  const file = await sandbox(liveImage, py("try:\n with open('/work/large','wb') as f: f.write(b'x'*(17*1024*1024))\nexcept OSError: print('file_limited')"), 'run');
  expect(file.stdout.trim()).toBe('file_limited');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const wall = await sandbox(liveImage, py("import time; time.sleep(60)"), 'run');
    expect(wall.timeout).toBe(true);
    const diagnostic = JSON.parse(String(log.mock.calls[0]?.[0]));
    expect(diagnostic).toMatchObject({ event: 'execution_sandbox_timeout', executionId: job.executionId, phase: 'run', runtime: 'python' });
    const allowed = ['event', 'executionId', 'phase', 'runtime', 'commandElapsedMs', 'elapsedMs', 'running',
      'containerStartedAt', 'containerFinishedAt', 'oomKilled', 'exitCode'];
    expect(Object.keys(diagnostic).every(key => allowed.includes(key))).toBe(true);
  } finally { log.mockRestore(); }
}, 120000);
