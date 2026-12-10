import { describe, expect, it } from 'vitest';
import { applyPatch } from './patch';

const patch = (edits: Array<[number, number, string]>) => ({
  id: 'p',
  path: 'f',
  description: '',
  edits: edits.map(([startLine, endLine, replacement]) => ({ startLine, endLine, replacement })),
});

describe('applyPatch', () => {
  const src = 'a\nb\nc\nd';
  it('replaces a range', () => {
    expect(applyPatch(src, patch([[2, 3, 'X\nY\nZ']]))).toEqual({ ok: true, content: 'a\nX\nY\nZ\nd' });
  });
  it('deletes lines with an empty replacement', () => {
    expect(applyPatch(src, patch([[2, 2, '']]))).toEqual({ ok: true, content: 'a\nc\nd' });
  });
  it('inserts when endLine = startLine - 1', () => {
    expect(applyPatch(src, patch([[3, 2, 'new']]))).toEqual({ ok: true, content: 'a\nb\nnew\nc\nd' });
  });
  it('applies several edits against original line numbers', () => {
    expect(applyPatch(src, patch([[1, 1, 'A'], [4, 4, 'D']]))).toEqual({ ok: true, content: 'A\nb\nc\nD' });
  });
  it('rejects overlapping, out-of-range and invalid edits', () => {
    expect(applyPatch(src, patch([[1, 2, 'x'], [2, 3, 'y']])).ok).toBe(false);
    expect(applyPatch(src, patch([[3, 9, 'x']])).ok).toBe(false);
    expect(applyPatch(src, patch([[0, 1, 'x']])).ok).toBe(false);
  });
});
