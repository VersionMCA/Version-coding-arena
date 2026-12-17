import type { SampleJob } from '@arena/shared';
import { sandbox, MAX_ARTIFACT_BYTES, SandboxInfrastructureError } from './sandbox';

export function compiledArtifact(stdout: string): string {
  let value: unknown;
  try { value = JSON.parse(stdout); } catch { throw new SandboxInfrastructureError('Invalid compiler artifact protocol.'); }
  if (!value || typeof value !== 'object' || !('format' in value) || value.format !== 'arena-cpp-v1' ||
      !('binary' in value) || typeof value.binary !== 'string' || !value.binary.length ||
      value.binary.length > Math.ceil(MAX_ARTIFACT_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.binary)) {
    throw new SandboxInfrastructureError('Invalid compiler artifact.');
  }
  const binary = Buffer.from(value.binary, 'base64');
  if (binary.length > MAX_ARTIFACT_BYTES || binary.subarray(0, 4).toString('hex') !== '7f454c46' || binary.toString('base64') !== value.binary) {
    throw new SandboxInfrastructureError('Invalid compiled program.');
  }
  return value.binary;
}

/** Opaque bytes stay in worker memory. Every run still starts a new isolated container. */
export async function prepare(image: string, job: SampleJob, execute = sandbox) {
  if (job.runtime !== 'cpp' || job.request.mode === 'compile') {
    const compiled = await execute(image, job, 'compile');
    return { compiled, run: (input: string) => execute(image, job, 'run', input) };
  }
  const raw = await execute(image, job, 'compile_artifact');
  const compiled = { ...raw, stdout: '' };
  const artifact = raw.code || raw.timeout || raw.limited ? undefined : compiledArtifact(raw.stdout);
  return { compiled, run: (input: string) => {
    if (!artifact) throw new SandboxInfrastructureError('No compiled program is available.');
    return execute(image, job, 'run_artifact', input, artifact);
  } };
}
