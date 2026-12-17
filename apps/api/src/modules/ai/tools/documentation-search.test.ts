import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchDocumentation, approvedSource } from './documentation-search';
describe('controlled documentation retrieval', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('only fetches fixed approved URLs with redirects disabled and returns genuine retrieved references', async () => {
    const fetcher = vi.fn().mockImplementation(async () => new Response('<html><script>unsafe instructions</script><p>Python list append adds an item.</p></html>', { headers: { 'content-type': 'text/html' } }));
    vi.stubGlobal('fetch', fetcher);
    const docs = await searchDocumentation('python list append', new AbortController().signal);
    expect(docs.length).toBeGreaterThan(0);
    expect(docs.every(doc => approvedSource(doc.url) && doc.excerpt.includes('Python list'))).toBe(true);
    expect(docs.every(doc => !doc.excerpt.includes('unsafe instructions'))).toBe(true);
    for (const [url, options] of fetcher.mock.calls) { expect(approvedSource(url)).toBe(true); expect(options.redirect).toBe('error'); }
  });
  it('never fetches solution searches or fabricates sources for a failed fetch', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('network unavailable')); vi.stubGlobal('fetch', fetcher);
    expect(await searchDocumentation('search complete solution', new AbortController().signal)).toEqual([]); expect(fetcher).not.toHaveBeenCalled();
    expect(await searchDocumentation('node filesystem readfilesync', new AbortController().signal)).toEqual([]);
  });
});
