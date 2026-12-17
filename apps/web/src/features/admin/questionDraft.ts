import type { AdminQuestion, AdminQuestionInput } from '@arena/shared/admin';

export function newQuestion(eventId: string, runtime: AdminQuestionInput['runtime'] = 'cpp'): AdminQuestionInput {
  const entryFile = { cpp: 'main.cpp', python: 'main.py', javascript: 'main.js' }[runtime];
  const content = { cpp: '#include <iostream>\nint main() {\n    // Write your solution here.\n    return 0;\n}\n',
    python: 'import sys\n\n# Write your solution here.\n', javascript: "'use strict';\nconst fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8');\n// Write your solution here.\n" }[runtime];
  return { eventId, slug: '', title: '', summary: '', description: '', requirements: [], instructions: [], tags: [], difficulty: 'easy',
    maxScore: 100, runtime, entryFile, permissions: { canCreateFiles: false, canRenameFiles: false, canDeleteFiles: false },
    files: [{ path: entryFile, content, language: runtime, editable: true }], testCases: [] };
}
export function editableQuestion(question: AdminQuestion): AdminQuestionInput {
  const { id: _id, version: _version, locked: _locked, published: _published, deleted: _deleted, ...input } = question;
  return structuredClone(input);
}
export function copyQuestion(question: AdminQuestion): AdminQuestionInput {
  const input = editableQuestion(question);
  return { ...input, title: input.title.slice(0, 153) + ' (copy)', slug: input.slug.slice(0, 75).replace(/-+$/, '') + '-copy', testCases: input.testCases.map(({ id: _id, ...test }) => test) };
}
export const questionSlug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
export function changeQuestionRuntime(question: AdminQuestionInput, runtime: AdminQuestionInput['runtime']) {
  const previous = newQuestion(question.eventId, question.runtime);
  const untouched = question.entryFile === previous.entryFile && JSON.stringify(question.files) === JSON.stringify(previous.files);
  const next = newQuestion(question.eventId, runtime);
  return { ...question, runtime, ...(untouched ? { files: next.files, entryFile: next.entryFile } : {}) };
}
