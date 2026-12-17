import { uuid } from '../../lib/uuid';
import type { EditorWorkspace, WorkspaceRecord } from '@arena/shared';
import { LocalWorkspaceStorage } from '../local/localWorkspaceStorage';
import { ServiceError, type WorkspaceStorage } from '../../services/types';

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;
interface Draft {
  base: string;
  revision: string;
  // An earlier PUT may have committed even if its response never arrived.
  predecessor?: string;
  workspace: EditorWorkspace;
}

function readLocal(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function tabId() {
  const key = 'arena:workspace-tab';
  try {
    const previous = sessionStorage.getItem(key);
    if (previous) return previous;
    const id = uuid();
    sessionStorage.setItem(key, id);
    return id;
  } catch { return uuid(); }
}

export function workspaceStorage(participant: string, event: string, challenge: string, request: Request): WorkspaceStorage {
  const path = '/workspaces/' + encodeURIComponent(challenge);
  const prefix = 'arena:draft:' + [participant, event, challenge].map(encodeURIComponent).join(':') + ':';
  const tabPrefix = prefix + tabId() + ':';
  // An unmounted editor can still be finishing a PUT when its challenge is reopened.
  const key = tabPrefix + uuid();
  const legacy = new LocalWorkspaceStorage();
  let base = '';
  let pending: Draft | undefined;
  let attempted: string | undefined;
  let queue = Promise.resolve();
  let loading: Promise<EditorWorkspace> | undefined;
  let recovered: { key: string; raw: string } | undefined;
  let legacyRaw: string | null = null;
  const legacyKey = 'arena:workspace:' + participant + ':' + challenge;

  function findDraft(): Draft | undefined {
    let keys: string[];
    try { keys = Object.keys(localStorage).filter(k => k.startsWith(prefix)); } catch { return; }
    // Prefer this tab. Distinct keys preserve both copies if two tabs edit concurrently.
    const candidates = keys.flatMap(k => {
      const raw = readLocal(k);
      if (!raw) return [];
      const draft: Draft = JSON.parse(raw);
      if (draft.workspace.challengeId !== challenge) throw new Error('The local workspace recovery file is invalid.');
      return [{ key: k, raw, draft }];
    }).sort((a, b) => Number(b.key.startsWith(tabPrefix)) - Number(a.key.startsWith(tabPrefix)) ||
      b.draft.workspace.updatedAt.localeCompare(a.draft.workspace.updatedAt));
    const chosen = candidates[0];
    if (chosen) recovered = chosen;
    return chosen?.draft;
  }

  function clearRecovery() {
    if (recovered && readLocal(recovered.key) === recovered.raw) localStorage.removeItem(recovered.key);
    if (legacyRaw && readLocal(legacyKey) === legacyRaw) localStorage.removeItem(legacyKey);
    recovered = undefined;
    legacyRaw = null;
  }

  async function load() {
    const draft = findDraft();
    let remote: WorkspaceRecord;
    try { remote = await request<WorkspaceRecord>(path); }
    catch (err) {
      if (!draft || !(err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE')) throw err;
      base = draft.base;
      attempted = draft.predecessor ?? draft.revision;
      pending = draft;
      return draft.workspace;
    }
    base = remote.revision;
    if (draft && remote.revision !== draft.revision) {
      base = remote.revision === draft.predecessor ? remote.revision : draft.base;
      attempted = draft.revision;
      pending = draft;
      return draft.workspace;
    }
    if (draft) { clearRecovery(); return remote.workspace; }
    const old = await legacy.load(participant, challenge);
    if (old) {
      legacyRaw = readLocal(legacyKey);
      // An old browser-only copy has no revision. Import only over untouched starters.
      base = remote.initial ? remote.revision : uuid();
      const workspace = { ...old, files: old.files.map(f => ({ ...f,
        fileId: remote.workspace.files.find(s => s.path === f.path)?.fileId ?? uuid() })) };
      pending = { base, revision: uuid(), workspace };
      return workspace;
    }
    return remote.workspace;
  }

  let detached = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  function stopRetry() {
    clearTimeout(retry);
    window.removeEventListener('online', retryDetached);
  }
  function retryDetached() {
    stopRetry();
    const raw = readLocal(key);
    // A reopened editor may already have taken responsibility for this draft.
    if (!detached || !pending || !raw || (JSON.parse(raw) as Draft).revision !== pending.revision) return;
    void storage.save(participant, pending.workspace).catch(scheduleRetry);
  }
  function scheduleRetry(err: unknown) {
    if (!detached || !(err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE')) return;
    stopRetry();
    window.addEventListener('online', retryDetached);
    retry = setTimeout(retryDetached, 10000);
  }

  const storage: WorkspaceStorage = {
    load: () => {
      detached = false;
      stopRetry();
      return loading ??= load();
    },
    detach() {
      detached = true;
      if (pending) void queue.catch(scheduleRetry);
    },
    pending: () => !!pending,
    async save(_participant, workspace) {
      if (!base) throw new Error('Load the workspace before saving.');
      const draft: Draft = { base, revision: uuid(), predecessor: attempted, workspace };
      pending = draft;
      // Run synchronously, including on pagehide, before waiting for an earlier request.
      let storageFailed = false;
      function checkpoint() {
        try {
          localStorage.setItem(key, JSON.stringify(draft));
          // Move recovered work only after its replacement is durable. Repeated offline
          // challenge switches must not leave superseded drafts to be restored later.
          clearRecovery();
        }
        catch { storageFailed = true; }
      }
      checkpoint();
      async function send() {
        if (pending !== draft) return;
        if (attempted) {
          const remote = await request<WorkspaceRecord>(path);
          if (remote.revision === attempted) base = attempted;
          if (pending !== draft) return;
        }
        draft.base = base;
        draft.predecessor = attempted;
        attempted = draft.revision;
        checkpoint();
        await request(path, { method: 'PUT', body: JSON.stringify({ base, revision: draft.revision, workspace }) });
        base = draft.revision;
        attempted = undefined;
        if (pending === draft) {
          pending = undefined;
          const raw = readLocal(key);
          if (raw && (JSON.parse(raw) as Draft).revision === draft.revision) localStorage.removeItem(key);
          clearRecovery();
        }
      }
      queue = queue.catch(() => {}).then(send);
      try { await queue; }
      catch (err) {
        if (storageFailed) throw new Error('Server save failed and browser recovery storage is full or unavailable. Download your edits.');
        throw err;
      }
    },
    async clear() {
      await queue.catch(() => {});
      const raw = readLocal(key);
      if (raw && (JSON.parse(raw) as Draft).revision === pending?.revision) localStorage.removeItem(key);
      clearRecovery();
      pending = undefined;
    },
  };
  return storage;
}
