import type { ExecutionResult, SampleJob } from '@arena/shared';
import { sandbox, type ProcessResult } from './sandbox';
import { prepare } from './prepare';

export const normalizedOutput = (text: string) => text.replace(/\r\n/g, '\n').trimEnd();
export async function evaluate(job: SampleJob, image: string, run = sandbox): Promise<ExecutionResult> {
  const start = Date.now();
  const result: ExecutionResult = { id: job.executionId, challengeId: job.request.challengeId, mode: job.request.mode,
    status: 'completed', source: 'live', compileOutput: '', stdout: '', stderr: '', tests: [], durationMs: 0, finishedAt: '' };
  function failure(p: ProcessResult) { return p.timeout || p.code === 137 || p.code === 152 ? 'timeout' : 'runtime_error'; }
  const prepared = await prepare(image, job, run);
  const compiled = prepared.compiled;
  result.compileOutput = compiled.stdout + compiled.stderr;
  if (compiled.timeout || compiled.limited || compiled.code) result.status = compiled.timeout ? 'timeout' : 'compile_error';
  else if (job.request.mode === 'sample') {
    for (const sample of job.samples) {
      if (Date.now() - start > 180000) { result.status = 'timeout'; break; }
      const began = Date.now();
      const p = await prepared.run(sample.input);
      if (result.tests.reduce((bytes, test) => bytes + (test.actualOutput?.length ?? 0), 0) + p.stdout.length > 65536) {
        p.stdout = p.stdout.slice(0, 1024);
        p.limited = true;
      }
      const status = p.timeout || p.code || p.limited ? failure(p) : 'completed';
      if (status !== 'completed') result.status = status;
      result.stdout = p.stdout;
      result.stderr = p.stderr;
      result.tests.push({ testId: sample.id, name: sample.name, isPublic: true, input: sample.input, expectedOutput: sample.expectedOutput,
        actualOutput: p.stdout, durationMs: Date.now() - began,
        status: status === 'timeout' ? 'timeout' : status !== 'completed' ? 'error' :
          normalizedOutput(p.stdout) === normalizedOutput(sample.expectedOutput) ? 'passed' : 'failed',
        message: p.limited ? 'Output exceeded 64 KiB.' : p.code ? 'Program exited unsuccessfully.' : undefined });
    }
  }
  result.durationMs = Date.now() - start;
  result.finishedAt = new Date().toISOString();
  return result;
}
