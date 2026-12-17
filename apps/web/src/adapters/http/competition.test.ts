import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AIJob } from '@arena/shared';
import { competitionServices } from './competition';

const ticket = { token: 'test-session-token', expiresAt: '2099-01-01T00:00:00.000Z' };
const completed: AIJob = { id: 'owned-job', status: 'COMPLETED', message: 'Check the boundary.', context: [], references: [],
  usage: { used: 1, budget: 15, remaining: 14 } };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('protected demo API access', () => {
  it('includes same-origin access cookies when entering without a participant session', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ ok: true, data: { ...ticket,
      participant: { id: 'p', registrationId: 'DEMO-NEW', displayName: 'Demo Participant', role: 'participant' } } }));
    vi.stubGlobal('fetch', fetcher);
    await competitionServices().auth.enter('Demo Participant', 'DEMO-NEW');
    const [path, init] = fetcher.mock.calls[0]!;
    expect(path).toBe('/api/v1/auth/enter');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers.has('Authorization')).toBe(false);
  });

  it('retains Bearer authentication alongside access cookies for protected API requests', async () => {
    sessionStorage.setItem('arena:api-session', JSON.stringify(ticket));
    const fetcher = vi.fn().mockResolvedValue(json({ ok: true, data: { id: 'event' } }));
    vi.stubGlobal('fetch', fetcher);
    await competitionServices().event.getSession();
    expect(fetcher.mock.calls[0]![1].credentials).toBe('same-origin');
    expect(fetcher.mock.calls[0]![1].headers.get('Authorization')).toBe('Bearer ' + ticket.token);
  });

  it('explains a Cloudflare 401 and keeps the existing application session', async () => {
    sessionStorage.setItem('arena:api-session', JSON.stringify(ticket));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Cloudflare access denied', { status: 401, headers: { 'Content-Type': 'text/plain' } })));
    const services = competitionServices(), signedOut = vi.fn(); services.auth.onSignedOut?.(signedOut);
    await expect(services.event.getSession()).rejects.toThrow('needs email verification');
    expect(signedOut).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('arena:api-session')).not.toBeNull();
  });

  it('still signs out when the application rejects its actual Bearer session', async () => {
    sessionStorage.setItem('arena:api-session', JSON.stringify(ticket));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'Sign in again.' } }, 401)));
    const services = competitionServices(), signedOut = vi.fn(); services.auth.onSignedOut?.(signedOut);
    await expect(services.event.getSession()).rejects.toThrow('Sign in again.');
    expect(signedOut).toHaveBeenCalledOnce(); expect(sessionStorage.getItem('arena:api-session')).toBeNull();
  });

  it('also sends access cookies on local SSE while preserving the Bearer token', async () => {
    sessionStorage.setItem('arena:api-session', JSON.stringify(ticket));
    const fetcher = vi.fn().mockResolvedValue(new Response(`data: ${JSON.stringify(completed)}\n\n`));
    vi.stubGlobal('fetch', fetcher);
    expect((await competitionServices().ai.follow('owned-job', vi.fn(), new AbortController().signal)).status).toBe('COMPLETED');
    expect(fetcher.mock.calls[0]![1].credentials).toBe('same-origin');
    expect(fetcher.mock.calls[0]![1].headers.Authorization).toBe('Bearer ' + ticket.token);
  });

  it('does not discard the participant session if an SSE connection hits the email gate', async () => {
    sessionStorage.setItem('arena:api-session', JSON.stringify(ticket));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Cloudflare access denied', { status: 401, headers: { 'Content-Type': 'text/plain' } })));
    const services = competitionServices(), signedOut = vi.fn(); services.auth.onSignedOut?.(signedOut);
    await expect(services.ai.follow('owned-job', vi.fn(), new AbortController().signal)).rejects.toThrow('needs email verification');
    expect(signedOut).not.toHaveBeenCalled();
  });
});
