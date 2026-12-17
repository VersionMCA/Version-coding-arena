export const MAX_PATH_LENGTH = 120;
export const MAX_FILES = 50;

export type PathCheck = { ok: true; path: string } | { ok: false; reason: string };

const SEGMENT = /^[A-Za-z0-9._-]+$/;

/**
 * Validates a path for a NEW or RENAMED file against the existing set.
 * `ignore` excludes the file being renamed from collision checks.
 */
export function validateNewPath(path: string, existing: readonly string[], ignore?: string): PathCheck {
  if (!path) return { ok: false, reason: 'Enter a file name.' };
  if (path.length > MAX_PATH_LENGTH) return { ok: false, reason: `Path is longer than ${MAX_PATH_LENGTH} characters.` };
  if (path.startsWith('/') || path.endsWith('/')) return { ok: false, reason: 'Path cannot start or end with "/".' };

  const segments = path.split('/');
  for (const segment of segments) {
    if (segment === '.' || segment === '..') return { ok: false, reason: 'Path cannot contain "." or ".." segments.' };
    if (segment in Object.prototype || segment.endsWith('.') || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(segment)) {
      return { ok: false, reason: 'That file name is reserved.' };
    }
    if (!SEGMENT.test(segment)) {
      return { ok: false, reason: 'Use only letters, digits, ".", "_" and "-" in names.' };
    }
  }

  const others = existing.filter((p) => p !== ignore);
  if (!ignore && others.length >= MAX_FILES) return { ok: false, reason: `A project can hold at most ${MAX_FILES} files.` };

  const lower = path.toLowerCase();
  for (const other of others) {
    const o = other.toLowerCase();
    if (o === lower) return { ok: false, reason: `"${other}" already exists.` };
    if (o.startsWith(lower + '/')) return { ok: false, reason: `"${path}" is already used as a folder.` };
    if (lower.startsWith(o + '/')) return { ok: false, reason: `"${other}" is a file, so it cannot also be a folder.` };
  }
  return { ok: true, path };
}
