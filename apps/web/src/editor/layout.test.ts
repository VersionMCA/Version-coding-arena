import { describe, expect, it, vi } from 'vitest';
import { createLayoutStore, DEFAULT_LAYOUT, fitSidePanels, LAYOUT_KEY, normalizeLayout } from './layout';

describe('workspace layout preferences', () => {
  it('recovers from malformed or unavailable storage and rejects invalid values', () => {
    window.localStorage.setItem(LAYOUT_KEY, '{invalid');
    expect(createLayoutStore().getState().problemWidth).toBe(DEFAULT_LAYOUT.problemWidth);
    const blocked = { getItem: () => { throw Error('blocked'); }, setItem: () => { throw Error('blocked'); } };
    const store = createLayoutStore(blocked);
    expect(() => store.getState().show('showFiles', false)).not.toThrow();
    expect(store.getState().showFiles).toBe(false);
    expect(normalizeLayout({ problemWidth: 9000, aiWidth: -1, filesWidth: NaN, resultsHeight: Infinity, showAI: 'false' }))
      .toMatchObject({ problemWidth: 520, aiWidth: 220, filesWidth: DEFAULT_LAYOUT.filesWidth,
        resultsHeight: DEFAULT_LAYOUT.resultsHeight, showAI: true });
  });
  it('saves on drag completion and restores preferences without touching code recovery', () => {
    const setItem = vi.fn((key: string, value: string) => window.localStorage.setItem(key, value));
    const storage = { getItem: (key: string) => window.localStorage.getItem(key), setItem };
    window.localStorage.setItem('arena:workspace:recovery', 'unsaved participant code');
    const store = createLayoutStore(storage);
    for (let width = 300; width <= 350; width++) store.getState().resize('problemWidth', width);
    expect(setItem).not.toHaveBeenCalled();
    store.getState().commit();
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(createLayoutStore(storage).getState().problemWidth).toBe(350);
    store.getState().focus();
    expect(store.getState()).toMatchObject({ showProblem: false, showAI: false, showResults: false, showFiles: true });
    store.getState().reset();
    expect(store.getState()).toMatchObject(DEFAULT_LAYOUT);
    expect(window.localStorage.getItem('arena:workspace:recovery')).toBe('unsaved participant code');
  });
  it('fits large saved widths to a laptop while keeping space for the editor', () => {
    const layout = { ...DEFAULT_LAYOUT, problemWidth: 520, aiWidth: 480 };
    for (const width of [1280, 1440, 1920]) {
      const fitted = fitSidePanels(layout, width);
      expect(fitted.problem).toBeGreaterThanOrEqual(200);
      expect(fitted.ai).toBeGreaterThanOrEqual(220);
      expect(width - 24 - 24 - fitted.problem - fitted.ai).toBeGreaterThanOrEqual(479.9);
    }
    expect(fitSidePanels({ ...layout, showAI: false }, 1280).ai).toBe(0);
    expect(layout.problemWidth).toBe(520);
  });
});
