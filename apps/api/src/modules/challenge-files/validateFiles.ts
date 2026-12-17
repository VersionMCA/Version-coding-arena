import type { Challenge, ExecutionFile } from '@arena/shared';
import { AppError } from '../../lib/errors';

export function validateChallengeFiles(challenge: Challenge, source: readonly ExecutionFile[]) {
  const runtime = challenge.runtime.language;
  if (runtime !== 'cpp' && runtime !== 'python' && runtime !== 'javascript') throw new AppError('VALIDATION_ERROR', 'Unsupported runtime.');
  const files = new Map(source.map(f => [f.path, f.content]));
  if (!files.has(challenge.runtime.entryFile)) throw new AppError('VALIDATION_ERROR', 'The runtime entry file is missing.');
  for (const f of challenge.files) {
    if (!f.editable && files.get(f.path) !== f.content) throw new AppError('FORBIDDEN', 'Read-only starter files must be preserved.');
  }
  const extraPaths = source.filter(f => !challenge.files.some(s => s.path === f.path));
  const missing = challenge.files.filter(f => !files.has(f.path));
  const renamed = challenge.permissions.canRenameFiles ? missing.filter(f => f.editable).length : 0;
  if (extraPaths.length > renamed) {
    throw new AppError('FORBIDDEN', 'Creating additional files is not allowed.');
  }
  if (!challenge.permissions.canDeleteFiles && missing.length > extraPaths.length) {
    throw new AppError('FORBIDDEN', 'Required starter files are missing.');
  }
  return runtime;
}
