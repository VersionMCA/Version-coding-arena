import { describe, expect, it } from 'vitest';
import type { Challenge } from '@arena/shared';
import { validateChallengeFiles } from './validateFiles';

const challenge: Challenge = {
  id: 'q', slug: 'q', title: 'Question', summary: '', description: '', requirements: [], instructions: [], tags: [],
  version: 1, difficulty: 'easy', maxScore: 100, runtime: { language: 'javascript', label: 'Node', entryFile: 'main.js' },
  permissions: { canCreateFiles: true, canRenameFiles: true, canDeleteFiles: false }, samples: [],
  files: [{ path: 'main.js', content: '', language: 'javascript', editable: true },
    { path: 'helper.js', content: '', language: 'javascript', editable: true },
    { path: 'package.json', content: '{}', language: 'json', editable: false }],
};
const source = () => challenge.files.map(({ path, content }) => ({ path, content }));

describe('participant file creation policy', () => {
  it('rejects additional paths even when legacy metadata enables creation', () => {
    expect(() => validateChallengeFiles(challenge, [...source(), { path: 'extra.js', content: '' }])).toThrow(/additional files/);
    expect(validateChallengeFiles(challenge, source())).toBe('javascript');
  });
  it('preserves explicitly allowed renames without allowing extra files or forbidden deletions', () => {
    const renamed = source().map(file => file.path === 'helper.js' ? { ...file, path: 'renamed.js' } : file);
    expect(validateChallengeFiles(challenge, renamed)).toBe('javascript');
    expect(() => validateChallengeFiles({ ...challenge, permissions: { ...challenge.permissions, canRenameFiles: false } }, renamed)).toThrow();
    const missing = source().filter(file => file.path !== 'helper.js');
    expect(() => validateChallengeFiles(challenge, missing)).toThrow();
  });
  it('keeps read-only files and the runtime entry protected', () => {
    expect(() => validateChallengeFiles(challenge, source().map(file => file.path === 'package.json' ? { ...file, content: 'changed' } : file))).toThrow(/Read-only/);
    const missingEntry = source().filter(file => file.path !== 'main.js');
    expect(() => validateChallengeFiles(challenge, missingEntry)).toThrow(/entry file/);
  });
});
