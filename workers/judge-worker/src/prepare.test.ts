import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { SampleJob } from '@arena/shared';
import { compiledArtifact, prepare } from './prepare';
import { preflight, type ProcessResult } from './sandbox';

const job: SampleJob = { executionId: randomUUID(), participantId: 'p', runtime: 'cpp', entryFile: 'main.cpp',
  request: { challengeId: 'c', mode: 'sample', files: [{ path: 'main.cpp', content: '' }] }, samples: [] };
const artifact = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 1, 2, 3, 4]).toString('base64');
const output = (stdout: string): ProcessResult => ({ stdout, stderr: '', code: 0, limited: false, timeout: false });
describe('compile-once boundary', () => {
  it('validates opaque artifact bytes without executing them on the host', () => {
    expect(compiledArtifact(JSON.stringify({ format: 'arena-cpp-v1', binary: artifact }))).toBe(artifact);
    for (const bad of ['{}', 'not JSON', JSON.stringify({ format: 'arena-cpp-v1', binary: Buffer.from('text').toString('base64') }),
      JSON.stringify({ format: 'arena-cpp-v1', binary: artifact + '!' })]) expect(() => compiledArtifact(bad)).toThrow();
  });
  it('compiles once, strips artifact data from diagnostics, and invokes fresh execution per input', async () => {
    const execute = vi.fn().mockResolvedValueOnce(output(JSON.stringify({ format: 'arena-cpp-v1', binary: artifact })))
      .mockResolvedValue(output('ok'));
    const prepared = await prepare('image', job, execute);
    expect(prepared.compiled.stdout).toBe('');
    await prepared.run('one'); await prepared.run('two');
    expect(execute.mock.calls.map(call => call[2])).toEqual(['compile_artifact', 'run_artifact', 'run_artifact']);
    expect(execute.mock.calls[1]?.[4]).toBe(artifact);
  });
  it('does not execute a program after compilation fails', async () => {
    const execute = vi.fn().mockResolvedValue({ ...output(''), code: 65, stderr: 'compile failed' });
    const prepared = await prepare('image', job, execute);
    expect(prepared.compiled.code).toBe(65);
    expect(() => prepared.run('')).toThrow();
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

it.skipIf(!process.env.JUDGE_IMAGE)('live compiled C++: filesystem reset, CPU/memory/PID limits and no host artifacts', async () => {
  const image = process.env.JUDGE_IMAGE!;
  await preflight(image);
  const source = '#include <iostream>\n#include <fstream>\n#include <unistd.h>\nint main(){int mode;std::cin>>mode;if(mode==1){std::ofstream("/work/prior-case")<<"secret";std::cout<<"written";}else if(mode==2){while(true){}}else{std::cout<<(std::ifstream("/work/prior-case").good()?"leaked":"fresh")<<" "<<(getuid()!=0);std::string s;std::ifstream("/sys/fs/cgroup/memory.max")>>s;std::cout<<" "<<s;std::ifstream("/sys/fs/cgroup/pids.max")>>s;std::cout<<" "<<s;std::ifstream("assets/config.txt")>>s;std::cout<<" "<<s;}}';
  const prepared = await prepare(image, { ...job, request: { ...job.request, files: [
    { path: 'main.cpp', content: source }, { path: 'assets/config.txt', content: 'runtime-asset' },
  ] } });
  expect(prepared.compiled.code).toBe(0);
  expect(prepared.compiled.stdout).toBe('');
  expect((await prepared.run('1')).stdout).toBe('written');
  expect((await prepared.run('0')).stdout).toBe('fresh 1 268435456 64 runtime-asset');
  const loop = await prepared.run('2');
  expect(loop.timeout || loop.code === 137 || loop.code === 152).toBe(true);
}, 90000);
