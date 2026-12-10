import type { AIPatch } from '@arena/shared';

export type PatchResult = { ok: true; content: string } | { ok: false; reason: string };

/**
 * Applies an AIPatch to file text. Line numbers are 1-based and inclusive and refer to the file AS SENT
 * to the AI. Edits must not overlap. Returns a reason instead of throwing so the UI can display it.
 */
export function applyPatch(content: string, patch: AIPatch): PatchResult {
  const lines = content.split('\n');
  const edits = [...patch.edits].sort((a, b) => b.startLine - a.startLine);

  for (const e of edits) {
    if (!Number.isInteger(e.startLine) || !Number.isInteger(e.endLine) || e.startLine < 1 || e.endLine < e.startLine - 1) {
      return { ok: false, reason: 'The patch contains an invalid line range.' };
    }
    if (e.endLine > lines.length) {
      return { ok: false, reason: 'The patch refers to lines beyond the end of the file. The file may have changed.' };
    }
  }
  for (let i = 1; i < edits.length; i++) {
    const later = edits[i - 1];
    const earlier = edits[i];
    if (later && earlier && earlier.endLine >= later.startLine) {
      return { ok: false, reason: 'The patch contains overlapping edits.' };
    }
  }
  for (const e of edits) {
    const replacement = e.replacement === '' ? [] : e.replacement.split('\n');
    lines.splice(e.startLine - 1, e.endLine - e.startLine + 1, ...replacement);
  }
  return { ok: true, content: lines.join('\n') };
}
