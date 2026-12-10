import { describe, expect, it } from 'vitest';
import { buildTree, validateNewPath } from './paths';

describe('validateNewPath', () => {
  const existing = ['src/a.js', 'README.md'];
  it('accepts a normal nested path', () => {
    expect(validateNewPath('src/b.js', existing)).toEqual({ ok: true, path: 'src/b.js' });
  });
  it.each(['', '  ', '/abs.js', 'a/../b.js', '../x', 'a//b', 'bad name.js', 'x/', 'a\\..\\b'])('rejects %j', (input) => {
    expect(validateNewPath(input, existing).ok).toBe(false);
  });
  it('rejects case-insensitive duplicates', () => {
    expect(validateNewPath('SRC/A.js', existing).ok).toBe(false);
  });
  it('rejects file/folder collisions both ways', () => {
    expect(validateNewPath('src', existing).ok).toBe(false);
    expect(validateNewPath('README.md/x.js', existing).ok).toBe(false);
  });
  it('allows renaming a file to its own path when ignored', () => {
    expect(validateNewPath('src/a.js', existing, 'src/a.js').ok).toBe(true);
  });
  it('enforces the file limit', () => {
    const many = Array.from({ length: 50 }, (_, i) => `f${i}.js`);
    expect(validateNewPath('extra.js', many).ok).toBe(false);
  });
});

describe('buildTree', () => {
  it('sorts folders before files', () => {
    const tree = buildTree(['b.js', 'src/z.js', 'a.js', 'src/lib/y.js']);
    expect(tree.map((n) => n.name)).toEqual(['src', 'a.js', 'b.js']);
    expect(tree[0]?.children.map((n) => n.name)).toEqual(['lib', 'z.js']);
  });
});
