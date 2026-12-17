import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Challenge, EditorWorkspace } from '@arena/shared';
import { MOCK_CHALLENGES } from '../../adapters/mock/challengeData';
import type { WorkspaceStorage } from '../../services/types';
import { createEditorStore } from './editorStore';

const js = MOCK_CHALLENGES.find((c) => c.id === 'ch-js-cart') as Challenge;
const cpp = MOCK_CHALLENGES.find((c) => c.id === 'ch-cpp-window') as Challenge;

function memoryStorage() {
  const data = new Map<string, EditorWorkspace>();
  const storage: WorkspaceStorage & { failNext: boolean; saves: number } = {
    failNext: false,
    saves: 0,
    async load(p, c) {
      return data.get(`${p}:${c}`) ?? null;
    },
    async save(p, w) {
      if (storage.failNext) {
        storage.failNext = false;
        throw new Error('quota exceeded');
      }
      storage.saves++;
      data.set(`${p}:${w.challengeId}`, structuredClone(w));
    },
    async clear(p, c) {
      data.delete(`${p}:${c}`);
    },
  };
  return storage;
}

function setup(delay = 1500) {
  const storage = memoryStorage();
  const live = new Map<string, string>();
  const store = createEditorStore({
    participantId: 'p1',
    storage,
    readLive: (path) => live.get(path),
    autosaveDelayMs: delay,
  });
  return { storage, live, store };
}

describe('editorStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('loads starter files and opens the entry file', async () => {
    const { store } = setup();
    await store.getState().load(js);
    const s = store.getState();
    expect(s.status).toBe('ready');
    expect(Object.keys(s.files)).toHaveLength(6);
    expect(s.activePath).toBe('src/index.js');
    expect(s.openPaths).toEqual(['src/index.js']);
  });

  it('tracks dirty state against saved content and clears it when edits are undone', async () => {
    const { store, live } = setup();
    await store.getState().load(cpp);
    const original = store.getState().files['main.cpp']!.content;
    live.set('main.cpp', original + '//x');
    store.getState().markEdited('main.cpp');
    expect(store.getState().dirty['main.cpp']).toBe(true);
    expect(store.getState().saveStatus).toBe('unsaved');
    live.set('main.cpp', original);
    store.getState().markEdited('main.cpp');
    expect(store.getState().dirty['main.cpp']).toBeUndefined();
    expect(store.getState().saveStatus).toBe('saved');
  });

  it('debounces autosave: many edits cause one storage write', async () => {
    const { store, live, storage } = setup(1000);
    await store.getState().load(cpp);
    const base = storage.saves;
    for (let i = 0; i < 20; i++) {
      live.set('main.cpp', `edit ${i}`);
      store.getState().markEdited('main.cpp');
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(storage.saves).toBe(base);
    await vi.advanceTimersByTimeAsync(1100);
    expect(storage.saves).toBe(base + 1);
    expect(store.getState().saveStatus).toBe('saved');
    expect(store.getState().files['main.cpp']!.savedContent).toBe('edit 19');
  });

  it('restores a saved workspace including tabs, and keeps edits across reload', async () => {
    const a = setup();
    await a.store.getState().load(js);
    a.store.getState().openFile('src/cart.js');
    a.live.set('src/cart.js', '// mine');
    a.store.getState().markEdited('src/cart.js');
    await a.store.getState().save();

    const b = createEditorStore({ participantId: 'p1', storage: a.storage, readLive: () => undefined });
    await b.getState().load(js);
    expect(b.getState().files['src/cart.js']!.content).toBe('// mine');
    expect(b.getState().openPaths).toEqual(['src/index.js', 'src/cart.js']);
    expect(b.getState().activePath).toBe('src/cart.js');
    expect(b.getState().notice).toBeNull();
  });

  it('keeps participants isolated by participant id', async () => {
    const a = setup();
    a.live.set('main.cpp', 'p1 work');
    await a.store.getState().load(cpp);
    a.store.getState().markEdited('main.cpp');
    await a.store.getState().save();
    const other = createEditorStore({ participantId: 'p2', storage: a.storage, readLive: () => undefined });
    await other.getState().load(cpp);
    expect(other.getState().files['main.cpp']!.content).not.toBe('p1 work');
  });

  it('restores read-only files from the challenge, ignoring tampered storage', async () => {
    const a = setup();
    await a.store.getState().load(js);
    const ws = await a.storage.load('p1', js.id);
    expect(ws).toBeNull();
    await a.storage.save('p1', {
      challengeId: js.id,
      challengeVersion: js.version,
      files: [{ path: 'package.json', language: 'json', content: 'TAMPERED', readOnly: false }],
      openPaths: [],
      activePath: null,
      updatedAt: new Date().toISOString(),
    });
    await a.store.getState().load(js);
    expect(a.store.getState().files['package.json']!.content).not.toBe('TAMPERED');
    expect(a.store.getState().files['package.json']!.readOnly).toBe(true);
  });

  it('adds new starter files when the challenge version changes without losing edits', async () => {
    const a = setup();
    await a.storage.save('p1', {
      challengeId: cpp.id,
      challengeVersion: 0,
      files: [{ path: 'main.cpp', language: 'cpp', content: 'old work', readOnly: false }],
      openPaths: ['main.cpp'],
      activePath: 'main.cpp',
      updatedAt: new Date().toISOString(),
    });
    await a.store.getState().load(cpp);
    expect(a.store.getState().files['main.cpp']!.content).toBe('old work');
    expect(a.store.getState().notice).toMatch(/updated this challenge/);
  });

  it('reports a failed save, keeps files dirty, and recovers on retry', async () => {
    const { store, live, storage } = setup();
    await store.getState().load(cpp);
    live.set('main.cpp', 'precious');
    store.getState().markEdited('main.cpp');
    storage.failNext = true;
    await store.getState().save();
    expect(store.getState().saveStatus).toBe('error');
    expect(store.getState().saveError).toMatch(/quota/);
    expect(store.getState().dirty['main.cpp']).toBe(true);
    await store.getState().save();
    expect(store.getState().saveStatus).toBe('saved');
    expect((await storage.load('p1', cpp.id))?.files[0]?.content).toBe('precious');
  });

  describe('file operations', () => {
    it('enforces challenge permissions', async () => {
      const { store } = setup();
      await store.getState().load(cpp);
      expect(store.getState().createFile('x.cpp').ok).toBe(false);
      expect(store.getState().deleteFile('main.cpp').ok).toBe(false);
      expect(store.getState().renameFile('main.cpp', 'y.cpp').ok).toBe(false);
    });

    it('rejects creation even with stale permissions and preserves permitted rename/delete', async () => {
      const { store, live } = setup();
      await store.getState().load({ ...js, permissions: { ...js.permissions, canCreateFiles: true } });
      expect(store.getState().createFile('src/new.js').ok).toBe(false);
      store.getState().openFile('src/cart.js');
      live.set('src/cart.js', 'hello');
      store.getState().markEdited('src/cart.js');
      expect(store.getState().renameFile('src/cart.js', 'src/renamed.js')).toEqual({ ok: true });
      const s = store.getState();
      expect(s.files['src/cart.js']).toBeUndefined();
      expect(s.files['src/renamed.js']!.content).toBe('hello');
      expect(s.dirty['src/renamed.js']).toBe(true);
      expect(s.activePath).toBe('src/renamed.js');
      expect(store.getState().deleteFile('src/renamed.js')).toEqual({ ok: true });
      expect(store.getState().files['src/renamed.js']).toBeUndefined();
      expect(store.getState().openPaths).not.toContain('src/renamed.js');
    });

    it('blocks duplicates, traversal and read-only mutations', async () => {
      const { store } = setup();
      await store.getState().load(js);
      expect(store.getState().createFile('src/cart.js').ok).toBe(false);
      expect(store.getState().createFile('../x.js').ok).toBe(false);
      expect(store.getState().deleteFile('package.json').ok).toBe(false);
      expect(store.getState().renameFile('package.json', 'p.json').ok).toBe(false);
      expect(store.getState().resetFile('package.json').ok).toBe(false);
      expect(store.getState().replaceContent('package.json', 'x').ok).toBe(false);
    });

    it('closing the active tab activates a neighbour', async () => {
      const { store } = setup();
      await store.getState().load(js);
      store.getState().openFile('src/cart.js');
      store.getState().openFile('src/tax.js');
      store.getState().closeFile('src/tax.js');
      expect(store.getState().activePath).toBe('src/cart.js');
      store.getState().closeFile('src/cart.js');
      store.getState().closeFile('src/index.js');
      expect(store.getState().activePath).toBeNull();
    });
  });

  describe('reset', () => {
    it('resetFile restores starter content and bumps the revision', async () => {
      const { store, live } = setup();
      await store.getState().load(js);
      live.set('src/cart.js', 'junk');
      store.getState().markEdited('src/cart.js');
      const rev = store.getState().revisions['src/cart.js'] ?? 0;
      store.getState().resetFile('src/cart.js');
      const s = store.getState();
      expect(s.files['src/cart.js']!.content).toBe(js.files.find((f) => f.path === 'src/cart.js')!.content);
      expect(s.revisions['src/cart.js']).toBe(rev + 1);
    });

    it('restores legacy files without losing code; explicit reset drops them and persists', async () => {
      const { store, storage } = setup();
      await storage.save('p1', { challengeId: js.id, challengeVersion: js.version,
        files: [...js.files.map(file => ({ path: file.path, content: file.content, language: file.language, readOnly: !file.editable })),
          { path: 'scratch.js', language: 'javascript', content: 'legacy code', readOnly: false }],
        openPaths: ['scratch.js'], activePath: 'scratch.js', updatedAt: new Date().toISOString() });
      await store.getState().load(js);
      expect(store.getState().files['scratch.js']?.content).toBe('legacy code');
      expect(store.getState().createFile('another.js').ok).toBe(false);
      expect(await store.getState().resetProject()).toEqual({ ok: true });
      expect(store.getState().files['scratch.js']).toBeUndefined();
      expect(Object.keys(store.getState().files)).toHaveLength(6);
      const saved = await storage.load('p1', js.id);
      expect(saved?.files.some((f) => f.path === 'scratch.js')).toBe(false);
    });
  });

  it('collectFiles flushes live text without marking it saved', async () => {
    const { store, live } = setup();
    await store.getState().load(cpp);
    live.set('main.cpp', 'live text');
    store.getState().markEdited('main.cpp');
    const files = store.getState().collectFiles();
    expect(files.map((file) => file.path)).toEqual(cpp.files.map((file) => file.path));
    expect(files.find((file) => file.path === 'main.cpp')?.content).toBe('live text');
    expect(store.getState().dirty['main.cpp']).toBe(true);
  });

  it('ignores a stale load that finishes after dispose', async () => {
    const { store } = setup();
    const p = store.getState().load(cpp);
    store.getState().dispose();
    await p;
    expect(store.getState().status).toBe('loading');
  });
});
