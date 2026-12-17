import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../app';
import { createLogger } from '../../lib/logger';
import { AppError } from '../../lib/errors';
import { DEV_SEED_PARTICIPANTS, InMemoryParticipantRepository } from '../auth/participantRepository';
import type { ExecutionService } from './execution.contract';

describe('sample execution HTTP authorization and validation', () => {
  it('authenticates, enforces role and ownership, validates payloads and returns a job handle', async () => {
    let owner = '';
    const id = randomUUID();
    const executions: ExecutionService = {
      async enqueue(participant, _request) { owner = participant; return { executionId: id }; },
      async getResult(participant) {
        if (participant !== owner) throw new AppError('NOT_FOUND', 'Execution not found.');
        return { status: 'queued' };
      },
    };
    const app = createApp({ executions, logger: createLogger('silent'), participants: new InMemoryParticipantRepository(DEV_SEED_PARTICIPANTS),
      env: { SESSION_SECRET: 'execution-test-execution-test-1234', SESSION_TTL_HOURS: 1, CORS_ORIGIN: 'http://localhost', NODE_ENV: 'test', ADMIN_USERNAME: 'test-organizer', ADMIN_PASSWORD: 'test-only-administrator-password' } });
    const login = async (registrationId: string) => (await request(app).post('/api/v1/auth/login').send({ registrationId })).body.data.token as string;
    const user = await login('VAI-1001'), other = await login('VAI-1002');
    const admin = (await request(app).post('/api/v1/auth/admin/login').send({ username: 'test-organizer', password: 'test-only-administrator-password' })).body.data.token as string;
    const endpoint = '/api/v1/executions';
    const body = { challengeId: 'c', mode: 'sample', files: [{ path: 'main.py', content: 'print(1)' }] };
    expect((await request(app).post(endpoint).send(body)).status).toBe(401);
    expect((await request(app).post(endpoint).auth(admin, { type: 'bearer' }).send(body)).status).toBe(403);
    expect((await request(app).post(endpoint).auth(user, { type: 'bearer' }).send({ ...body, files: [{ path: '../x', content: '' }] })).status).toBe(400);
    const created = await request(app).post(endpoint).auth(user, { type: 'bearer' }).send(body);
    expect(created.status).toBe(202);
    expect(created.body.data.executionId).toBe(id);
    expect((await request(app).get(endpoint + '/' + id).auth(other, { type: 'bearer' })).status).toBe(404);
    expect((await request(app).get(endpoint + '/' + id).auth(user, { type: 'bearer' })).body.data.status).toBe('queued');
  });
});
