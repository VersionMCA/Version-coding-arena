import type { AIJob } from '@arena/shared';
import { ServiceError, type AIService } from '../../services/types';
type Request = <T>(path: string, init?: RequestInit) => Promise<T>;
const FOLLOW_TIMEOUT_MS = 180000;

function pause(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); reject(new DOMException('AI connection stopped.', 'AbortError')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 1000);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}

export function httpAI(request: Request, stream: (path: string, signal: AbortSignal) => Promise<Response>,
  preferPolling = typeof location !== 'undefined' && location.hostname.endsWith('.trycloudflare.com')): AIService {
  return {
    ask: input => request('/ai/requests', { method: 'POST', body: JSON.stringify(input) }),
    getUsage: () => request('/ai/usage'),
    conversation: query => request('/ai/conversation?' + new URLSearchParams(query)),
    clear: query => request('/ai/conversation/clear', { method: 'POST', body: JSON.stringify(query) }),
    cancel: id => request(`/ai/requests/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
    async follow(id, update, signal) {
      // Quick Tunnels do not support SSE. Read the existing owned job; never resubmit or spend another credit.
      if (preferPolling) {
        const deadline = Date.now() + FOLLOW_TIMEOUT_MS;
        while (Date.now() < deadline) {
          signal.throwIfAborted();
          const job = await request<AIJob>(`/ai/requests/${encodeURIComponent(id)}`, { signal });
          signal.throwIfAborted();
          update(job);
          if (!['QUEUED', 'RUNNING'].includes(job.status)) return job;
          await pause(signal);
        }
        throw new ServiceError('SERVICE_UNAVAILABLE', 'AI response is taking too long. Refresh to recover the saved request.');
      }
      for (let reconnect = 0; reconnect < 3; reconnect++) {
        const response = await stream(`/ai/requests/${encodeURIComponent(id)}/events`, signal);
        if (!response.ok || !response.body) throw new ServiceError('SERVICE_UNAVAILABLE', 'The AI connection was interrupted. Retry to recover the saved request.');
        const reader = response.body.getReader();
        const decoder = new TextDecoder(); let buffer = '';
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            if (buffer.length > 65536) throw new Error('AI response exceeded its limit.');
            let boundary: number;
            while ((boundary = buffer.indexOf('\n\n')) >= 0) {
              const event = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
              if (!event.startsWith('data: ')) continue;
              const job = JSON.parse(event.slice(6)) as AIJob;
              update(job);
              if (!['QUEUED', 'RUNNING'].includes(job.status)) return job;
            }
          }
        } finally { await reader.cancel().catch(() => {}); }
        if (signal.aborted) throw new Error('AI connection stopped.');
        const job = await request<AIJob>(`/ai/requests/${encodeURIComponent(id)}`);
        update(job);
        if (!['QUEUED', 'RUNNING'].includes(job.status)) return job;
      }
      throw new ServiceError('SERVICE_UNAVAILABLE', 'AI connection interrupted. Refresh to restore the conversation.');
    },
  };
}
