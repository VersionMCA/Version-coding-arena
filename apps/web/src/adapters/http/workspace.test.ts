import { afterEach, expect, it } from 'vitest';
import type { WorkspaceRecord, WorkspaceWrite } from '@arena/shared';
import { ServiceError } from '../../services/types';
import { workspaceStorage } from './workspace';

function setup() {
  let remote: WorkspaceRecord = {
    initial: true, revision: crypto.randomUUID(),
    workspace: { challengeId: 'js', challengeVersion: 1, files: [], openPaths: [], activePath: null, updatedAt: new Date().toISOString() },
  };
  let gate = Promise.resolve();
  let loseResponse = false;
  const read = () => structuredClone(remote);
  const sent: WorkspaceWrite[] = [];
  async function request<T>(_path: string, init?: RequestInit) {
    if (!init?.body) return read() as T;
    const write: WorkspaceWrite = JSON.parse(String(init.body));
    sent.push(write);
    await gate;
    if (write.base !== remote.revision) throw new ServiceError('CONFLICT', 'Newer work exists.');
    remote = { initial: false, revision: write.revision, workspace: write.workspace };
    if (loseResponse) { loseResponse = false; throw new ServiceError('SERVICE_UNAVAILABLE', 'Response lost.'); }
    return { revision: write.revision } as T;
  }
  const open = (owner = 'participant', event = 'event') => workspaceStorage(owner, event, 'js', request);
  const edit = (content: string) => ({ ...read().workspace, files: [{ fileId: file, path: 'f.js', language: 'javascript' as const, content, readOnly: false }] });
  const file = crypto.randomUUID();
  return { open, edit, read, sent, block: () => { let resume!: () => void; gate = new Promise(resolve => { resume = resolve; }); return resume; },
    loseResponse: () => { loseResponse = true; } };
}
afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

it('orders overlapping saves and synchronously checkpoints the newer edit', async () => {
  const f = setup();
  const editor = f.open();
  await editor.load('participant', 'js');
  const release = f.block();
  const first = editor.save('participant', f.edit('one'));
  await Promise.resolve();
  await Promise.resolve();
  expect(f.sent).toHaveLength(1);
  const second = editor.save('participant', f.edit('two'));
  expect(Object.values(localStorage).join(' ')).toContain('two');
  release();
  await Promise.all([first, second]);
  expect(f.sent[1]?.base).toBe(f.sent[0]?.revision);
  expect(f.read().workspace.files[0]?.content).toBe('two');
  expect(localStorage.length).toBe(0);
});

it('recognizes an acknowledged database revision after a response was lost', async () => {
  const f = setup();
  const editor = f.open();
  await editor.load('participant', 'js');
  f.loseResponse();
  await expect(editor.save('participant', f.edit('one'))).rejects.toThrow('Response lost');
  await editor.save('participant', f.edit('two'));
  expect(f.read().workspace.files[0]?.content).toBe('two');
  expect(localStorage.length).toBe(0);
});

it('preserves a conflicting draft and isolates recovery by account and event', async () => {
  const f = setup();
  const a = f.open();
  const b = f.open();
  await Promise.all([a.load('participant', 'js'), b.load('participant', 'js')]);
  await a.save('participant', f.edit('server'));
  await expect(b.save('participant', f.edit('draft'))).rejects.toThrow('Newer work');
  const reopened = f.open();
  expect((await reopened.load('participant', 'js'))?.files[0]?.content).toBe('draft');
  for (const editor of [f.open('other'), f.open('participant', 'other-event')]) {
    expect((await editor.load('participant', 'js'))?.files[0]?.content).toBe('server');
  }
  await expect(reopened.save('participant', f.edit('new local text'))).rejects.toThrow('Newer work');
  expect(f.read().workspace.files[0]?.content).toBe('server');
  expect(localStorage.length).toBe(1);
});
