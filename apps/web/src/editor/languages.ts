import type { Language } from '@arena/shared';

const BY_EXTENSION: Record<string, Language> = {
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', h: 'cpp', c: 'cpp',
  py: 'python',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  json: 'json',
  md: 'markdown',
};

export const LANGUAGE_LABEL: Record<Language, string> = {
  cpp: 'C++',
  python: 'Python',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  json: 'JSON',
  markdown: 'Markdown',
  plaintext: 'Plain text',
};

export function languageFromPath(path: string): Language {
  const name = path.split('/').pop() ?? path;
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return 'plaintext';
  const extension = name.slice(dot + 1).toLowerCase();
  return Object.prototype.hasOwnProperty.call(BY_EXTENSION, extension) ? BY_EXTENSION[extension]! : 'plaintext';
}

/** Monaco language ids differ slightly from our contract (e.g. 'cpp' is 'cpp', 'plaintext' is 'plaintext'). */
export function monacoLanguageId(language: Language): string {
  return language;
}
