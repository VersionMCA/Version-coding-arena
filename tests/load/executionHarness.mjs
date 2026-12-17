import { testAdmin } from '../integration/adminCredentials.mjs';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { createServer as createPortReservation } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { testDatabaseUrl } from '../integration/testDatabase.mjs';

const require = createRequire(new URL('../../apps/api/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
const { Redis } = require('ioredis');
const { createApp } = require('./dist/app.js');
const { SampleQueue } = require('./dist/modules/execution/sampleQueue.js');
const { PrismaWorkspaces } = require('./dist/modules/challenge-files/workspaces.js');
const { CompetitionCatalog } = require('./dist/modules/challenges/catalog.js');
const { OfficialSubmissions } = require('./dist/modules/submissions/submissions.service.js');
const { Scoreboard } = require('./dist/modules/scoring/scoreboard.js');
const { AdminQuestions } = require('./dist/modules/admin/questions.js');
const { PrismaParticipantRepository } = require('./dist/modules/auth/participantRepository.js');
const { createLogger } = require('./dist/lib/logger.js');
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const exec = promisify(execFile);
export async function docker(...args) {
  return (await exec('docker', args, { windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024 })).stdout.trim();
}

function sources(language) {
  switch (language) {
    case 'cpp': return [
      ['main.cpp', '#include <iostream>\n#include <vector>\n#include "sum.h"\nint main(){ long long n,x;std::cin>>n;std::vector<long long> a;while(n-- && std::cin>>x)a.push_back(x);std::cout<<total(a)<<"\\n";}'],
      ['sum.h', '#include <vector>\nlong long total(const std::vector<long long>& values);'],
      ['sum.cpp', '#include "sum.h"\nlong long total(const std::vector<long long>& values){long long s=0;for(auto v:values)s+=v;return s;}'],
    ];
    case 'python': return [
      ['main.py', 'import sys\nfrom helpers import total\na=list(map(int,sys.stdin.read().split()))\nprint(total(a[1:1+a[0]]))'],
      ['helpers.py', 'def total(values):\n    return sum(values)'],
    ];
    case 'javascript': return [
      ['main.js', "const {total}=require('./helpers');const a=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(total(a.slice(1,1+a[0])));"],
      ['helpers.js', 'exports.total = values => values.reduce((a,b)=>a+b,0);'],
      ['package.json', '{"private":true,"type":"commonjs"}'],
    ];
  }
}

export async function openHarness(concurrency, { judging = false } = {}) {
  const url = testDatabaseUrl();
  if (!url) throw new Error('Configure the dedicated local arena_test database.');
  const run = 'load-' + randomUUID().slice(0, 12);
  const envFile = new URL('../../.env', import.meta.url);
  const configuredImage = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')).JUDGE_IMAGE : undefined;
  const image = process.env.JUDGE_IMAGE || configuredImage || await docker('image', 'inspect', 'arena-sandbox:local', '--format', '{{.Id}}');
  const container = 'arena006-redis-' + run;
  const db = new PrismaClient({ datasourceUrl: url });
  let redis, queue, server, worker;
  const workerDiagnostics = [];
  const participants = [];
  const challenges = [];
  let ownedEvent;
  const originalContainers = new Set((await docker('ps', '-aq', '--filter', 'name=arena-sample-')).split(/\s+/).filter(Boolean));
  async function stopWorker() {
    if (worker && worker.exitCode === null && worker.signalCode === null) {
      const stopped = once(worker, 'exit');
      worker.kill('SIGKILL');
      await stopped;
    }
    worker = undefined;
  }
  async function startWorker(workerImage = image) {
    await stopWorker();
    await redis.del('arena:execution:ready', 'arena:judging:ready');
    const env = Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'HOME', 'DOCKER_HOST', 'DOCKER_CONTEXT']
      .filter(k => process.env[k]).map(k => [k, process.env[k]]));
    worker = spawn(process.execPath, ['workers/judge-worker/dist/main.js'], {
      env: { ...env, REDIS_URL: redisUrl, JUDGE_IMAGE: workerImage, JUDGE_CONCURRENCY: String(concurrency), ...(judging ? { JUDGE_DATABASE_URL: url } : {}) },
      stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
    });
    let diagnosticBuffer = '';
    worker.stderr.on('data', chunk => {
      diagnosticBuffer += chunk.toString();
      const lines = diagnosticBuffer.split('\n');
      diagnosticBuffer = lines.pop();
      for (const line of lines) {
        try {
          workerDiagnostics.push({ at: Date.now(), ...JSON.parse(line) });
          if (workerDiagnostics.length > 500) workerDiagnostics.shift();
        } catch { /* Keep only the worker's structured events. */ }
      }
    });
    for (let i = 0; i < 60; i++) {
      if (await redis.exists('arena:execution:ready') && (!judging || await redis.exists('arena:judging:ready'))) return;
      if (worker.exitCode !== null) throw new Error('Worker preflight failed.');
      await sleep(500);
    }
    throw new Error('Worker readiness timed out.');
  }
  async function close() {
    await stopWorker();
    if (queue) await queue.close().catch(() => {});
    redis?.disconnect();
    if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    try {
      await db.submission.deleteMany({ where: { participantId: { in: participants.map(p => p.id) } } });
      await db.challengeScore.deleteMany({ where: { participantId: { in: participants.map(p => p.id) } } });
      await db.workspaceSnapshot.deleteMany({ where: { participantId: { in: participants.map(p => p.id) } } });
      await db.challenge.deleteMany({ where: { id: { in: challenges.map(c => c.id) } } });
      await db.participant.deleteMany({ where: { id: { in: participants.map(p => p.id) } } });
      if (ownedEvent) await db.eventSession.delete({ where: { id: ownedEvent.id } });
    } finally {
      await db.$disconnect();
      await docker('rm', '--force', container).catch(() => {});
    }
  }
  let redisUrl;
  try {
    const reservation = createPortReservation().listen(0, '127.0.0.1');
    await once(reservation, 'listening');
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    await docker('run', '-d', '--name', container, '--memory=192m', '--cpus=0.25', '-p', '127.0.0.1:' + port + ':6379',
      'redis:7-alpine', 'redis-server', '--appendonly', 'yes', '--maxmemory', '128mb', '--maxmemory-policy', 'noeviction');
    const state = JSON.parse(await docker('inspect', container))[0];
    redisUrl = 'redis://127.0.0.1:' + state.NetworkSettings.Ports['6379/tcp'][0].HostPort;
    redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
    redis.on('error', () => {});
    await db.$connect();
    const catalog = new CompetitionCatalog(db);
    if (judging) ownedEvent = await db.eventSession.create({ data: { id: run, name: 'Temporary judging fixture',
      status: 'LIVE', startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 3600000) } });
    const event = await catalog.event();
    for (const language of ['cpp', 'python', 'javascript']) {
      const id = run + '-' + language;
      const files = sources(language).map(([path, content]) => ({ path, content, language, editable: path !== 'package.json' }));
      const values = [[1, 2, 3], [-5, 10, 4, -2], Array.from({ length: 10000 }, (_, i) => i % 101 - 50)];
      const challenge = await db.challenge.create({ data: {
        id, eventId: event.id, slug: id, title: 'Execution load fixture', summary: 'Controlled integer sum', description: '',
        difficulty: 'EASY', maxScore: 1, runtimeLang: language, runtimeLabel: language, entryFile: files[0].path,
        isPublished: true, files: { create: files },
        testCases: { create: values.map((values, i) => ({ name: 'Public sample ' + i, position: i, isPublic: true,
          input: values.length + '\n' + values.join(' ') + '\n', expectedOutput: String(values.reduce((a,b) => a+b, 0)) })) },
      } });
      challenges.push({ ...challenge, files: files.map(({ path, content }) => ({ path, content })) });
    }
    const data = Array.from({ length: 150 }, (_, i) => ({ id: run + '-' + i, registrationId: 'L' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase(), displayName: 'Load participant' }));
    await db.participant.createMany({ data });
    participants.push(...data);
    queue = new SampleQueue(redisUrl, catalog);
    server = createApp({ executions: queue, catalog, submissions: new OfficialSubmissions(db, catalog, queue), scoreboard: new Scoreboard(db, catalog), adminQuestions: new AdminQuestions(db), workspaces: new PrismaWorkspaces(db, catalog), participants: new PrismaParticipantRepository(db), logger: createLogger('silent'),
      env: { SESSION_SECRET: randomUUID(), SESSION_TTL_HOURS: 2, ...testAdmin, NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost' } }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
    async function request(path, token, body) {
      const res = await fetch(base + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
        headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
      return { status: res.status, ...(await res.json()) };
    }
    const tokens = [];
    for (const participant of participants) {
      const login = await request('/auth/login', null, { registrationId: participant.registrationId });
      if (!login.ok) throw new Error('Load participant login failed.');
      tokens.push(login.data.token);
    }
    await startWorker();
    return { run, image, event, workerDiagnostics, redisUrl, base, container, redis, db, queue, participants, challenges, tokens, request, startWorker, stopWorker, close, originalContainers };
  } catch (err) { await close(); throw err; }
}
