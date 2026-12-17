#!/usr/bin/env node
import assert from 'node:assert/strict';
import os from 'node:os';
import { dirname } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { openHarness, docker, sleep } from './executionHarness.mjs';
import { resourceStream } from './executionResources.mjs';
import { recoveries } from './executionRecovery.mjs';

const option = name => process.argv.find(a => a.startsWith('--' + name + '='))?.split('=')[1];
const concurrency = Number(option('concurrency') || 2);
const sizes = (option('sizes') ?? '10,50,150').split(',').filter(Boolean).map(Number);
const mode = option('mode') ?? 'sample';
const runtime = option('runtime') ?? 'mixed';
assert.ok(['sample', 'compile'].includes(mode) && ['mixed', 'cpp', 'python', 'javascript'].includes(runtime));
const sustainedSeconds = Number(option('sustain-seconds') ?? 60);
const reportPath = option('report') || 'test-results/execution-load-' + Date.now() + '.json';
assert.ok([1, 2, 3, 4].includes(concurrency) && sizes.every(n => Number.isInteger(n) && n >= 1 && n <= 150));
assert.ok(Number.isInteger(sustainedSeconds) && sustainedSeconds >= 0 && sustainedSeconds <= 600);
if (os.freemem() < 512 * 1048576) throw new Error('At least 512 MiB of available host RAM is required to start this load test.');
const info = JSON.parse(await docker('info', '--format', '{{json .}}'));
if (concurrency * 512 * 1024 * 1024 > info.MemTotal || concurrency > Math.max(1, os.availableParallelism() / 2)) {
  throw new Error('Requested concurrency exceeds conservative laptop CPU/RAM limits.');
}
const report = { mode, runtime, date: new Date().toISOString(), hardware: { host: os.cpus()[0]?.model, hostLogicalCpus: os.cpus().length,
  hostRamMiB: os.totalmem() / 1048576, hostAvailableMiB: os.freemem() / 1048576,
  dockerCpus: info.NCPU, dockerRamMiB: info.MemTotal / 1048576 }, concurrency, workloads: [], recovery: [] };
const h = await openHarness(concurrency);
const dockerResources = resourceStream(h.container);
let safetyStop = false;
let currentResources;
let sampling = false;
let previousCpu = os.cpus().map(c => c.times);
let previousSampleAt = Date.now();
async function sample() {
  if (sampling || !currentResources) return;
  sampling = true;
  const resources = currentResources;
  try {
    const cpus = os.cpus().map(c => c.times);
    let idle = 0, total = 0;
    cpus.forEach((cpu, i) => { idle += cpu.idle - previousCpu[i].idle; total += Object.values(cpu).reduce((a,b) => a+b, 0) - Object.values(previousCpu[i]).reduce((a,b) => a+b, 0); });
    previousCpu = cpus;
    const meaningfulCpuSample = Date.now() - previousSampleAt >= 500;
    previousSampleAt = Date.now();
    const freeMiB = os.freemem() / 1048576;
    if (freeMiB < 256) {
      safetyStop = true;
      await h.queue.queue.pause();
    }
    const stats = dockerResources.samples.filter(s => s.at >= Date.now() - 2500);
    resources.push({ at: Date.now(), hostCpuPercent: meaningfulCpuSample && total ? 100 * (1 - idle / total) : 0, hostAvailableMiB: freeMiB,
      driverRssMiB: process.memoryUsage().rss / 1048576,
      dockerCpuCorePercent: Math.max(0, ...stats.map(s => s.cpuCorePercent)),
      dockerMemoryMiB: Math.max(0, ...stats.map(s => s.memoryMiB)) });
  } catch { /* Short-lived containers can disappear during stats sampling. */ }
  finally { sampling = false; }
}
const sampler = setInterval(() => void sample(), 5000);
const pct = (items, p) => {
  const sorted = [...items].sort((a,b) => a-b);
  return sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]) : null;
};
function distribution(values) { return { p50: pct(values, 0.5), p95: pct(values, 0.95), max: values.length ? Math.round(Math.max(...values)) : null }; }

async function enqueue(index, request) {
  const choices = runtime === 'mixed' ? h.challenges : h.challenges.filter(c => c.runtimeLang === runtime);
  const challenge = choices[index % choices.length];
  const began = performance.now();
  const response = await h.request('/executions', h.tokens[index], request ?? { challengeId: challenge.id, mode, files: challenge.files });
  return { mode: request?.mode ?? mode, index, challenge: challenge.runtimeLang, began, acceptedMs: performance.now() - began, response };
}
async function wait(accepted, maxMs = 720000) {
  const id = accepted.response.data.executionId;
  let response;
  while (!safetyStop && performance.now() - accepted.began < maxMs) {
    try {
      response = await h.request('/executions/' + id, h.tokens[accepted.index]);
      if (response.ok && response.data?.source) break;
      const job = await h.queue.queue.getJob(id);
      if (!job) break;
    } catch { /* A Redis or browser-connection interruption must not lose the execution ID. */ }
    await sleep(1500);
  }
  const endToEndMs = performance.now() - accepted.began;
  const job = await h.queue.queue.getJob(id);
  const successful = response?.ok && response.data?.status === 'completed' &&
    (accepted.mode === 'compile' ? response.data.tests.length === 0 : response.data.tests.length === 3 && response.data.tests.every(t => t.status === 'passed'));
  return { index: accepted.index, runtime: accepted.challenge, executionId: id, successful: !!successful, status: response?.ok ? response.data?.status : response?.error?.code || 'poll_timeout',
    acceptedMs: accepted.acceptedMs, endToEndMs,
    queueWaitMs: job?.processedOn ? job.processedOn - job.timestamp : null,
    executionMs: job?.finishedOn && job.processedOn ? job.finishedOn - job.processedOn : null };
}
async function runWorkload(name, count, sustained = 0) {
  console.log('Starting ' + name + ' at concurrency ' + concurrency);
  if (safetyStop) throw new Error('Stopped admissions because host available RAM fell below 256 MiB.');
  const resources = [];
  currentResources = resources;
  const resourceStart = Date.now();
  const started = performance.now(), cpuStart = process.cpuUsage();
  const jobs = [], errors = [];
  let completed = 0;
  const progress = setInterval(() => console.log(name + ': ' + completed + ' completed, elapsed ' + Math.round((performance.now() - started) / 1000) + ' s'), 30000);
  async function one(index) {
    if (safetyStop) return;
    const accepted = await enqueue(index);
    if (accepted.response.status !== 202) { errors.push({ status: accepted.response.status, code: accepted.response.error?.code }); return; }
    jobs.push(await wait(accepted));
    completed++;
  }
  try {
    await sample();
    if (!sustained) await Promise.all(Array.from({ length: count }, (_, i) => one(i)));
    else await Promise.all(Array.from({ length: count }, async (_, i) => {
      do { await one(i); await sleep(3000); } while (!safetyStop && performance.now() - started < sustained * 1000);
    }));
  } finally { clearInterval(progress); }
  const seconds = (performance.now() - started) / 1000;
  const cpu = process.cpuUsage(cpuStart);
  const containers = dockerResources.samples.filter(s => s.at >= resourceStart);
  const summary = { name, participants: count, elapsedSeconds: Math.round(seconds * 10) / 10,
    successful: jobs.filter(j => j.successful).length, failed: jobs.filter(j => !j.successful).length, rejected: errors.length,
    jobsPerSecond: Number((jobs.length / seconds).toFixed(3)),
    queueWaitMs: distribution(jobs.flatMap(j => j.queueWaitMs === null ? [] : [j.queueWaitMs])),
    executionMs: distribution(jobs.flatMap(j => j.executionMs === null ? [] : [j.executionMs])),
    endToEndMs: distribution(jobs.map(j => j.endToEndMs)), admissionMs: distribution(jobs.map(j => j.acceptedMs)),
    resources: { samples: resources.length, minHostAvailableMiB: Math.round(Math.min(...resources.map(r => r.hostAvailableMiB))),
      maxHostCpuPercent: Math.round(Math.max(...resources.map(r => r.hostCpuPercent))),
      maxDockerCpuCorePercent: Math.round(Math.max(0, ...containers.map(r => r.cpuCorePercent))),
      maxDockerMemoryMiB: Math.round(Math.max(0, ...containers.map(r => r.memoryMiB))),
      maxDriverRssMiB: Math.round(Math.max(...resources.map(r => r.driverRssMiB))), driverCpuMs: Math.round((cpu.user + cpu.system) / 1000) },
    diagnostics: h.workerDiagnostics.filter(d => d.at >= resourceStart), rejections: errors, jobs, resourceSamples: resources, containerSamples: containers };
  report.workloads.push(summary);
  console.log(JSON.stringify({ ...summary, jobs: undefined, resourceSamples: undefined, containerSamples: undefined }));
  if (jobs.length > 30) {
    const restored = await h.request('/executions/' + jobs[0].executionId, h.tokens[jobs[0].index]);
    summary.earliestResultRestorable = restored.status === 200 && !!restored.data?.source;
    if (!summary.earliestResultRestorable) process.exitCode = 1;
  }
  if (summary.failed || summary.rejected || safetyStop) process.exitCode = 1;
  currentResources = undefined;
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  if (safetyStop) throw new Error('Workload stopped because host available RAM fell below 256 MiB.');
}

try {
  console.log(JSON.stringify({ hardware: report.hardware, concurrency }));
  for (const n of sizes) await runWorkload('burst-' + n, n);
  if (sustainedSeconds) await runWorkload('sustained', 10, sustainedSeconds);
  if (process.argv.includes('--recovery')) report.recovery = await recoveries(h, { enqueue, wait });
} catch (err) { report.error = err.message; process.exitCode = 1; console.error(err.message); }
finally {
  clearInterval(sampler);
  dockerResources.stop();
  await h.close();
  // The independent watchdog has 25 seconds to clean up a container after an interrupted worker.
  for (let i = 0; i < 30; i++) {
    const remaining = (await docker('ps', '-aq', '--filter', 'name=arena-sample-')).split(/\s+/).filter(id => id && !h.originalContainers.has(id));
    if (!remaining.length) { report.orphanedContainers = 0; break; }
    report.orphanedContainers = remaining.length;
    await sleep(1000);
  }
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  console.log('Report saved to ' + reportPath);
  if (report.orphanedContainers) process.exitCode = 1;
}
