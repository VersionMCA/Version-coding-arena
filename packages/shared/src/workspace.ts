import { z } from 'zod';
import { filePathSchema, MAX_FILE_BYTES } from './schemas';
import { MAX_FILES, validateNewPath } from './paths';

export const starterFileId = (path: string) => 'starter:' + path;
export const MAX_WORKSPACE_BYTES = 1024 * 1024;

const file = z.object({
  fileId: z.union([z.string().uuid(), z.string().startsWith('starter:').max(128)]),
  path: filePathSchema,
  language: z.enum(['cpp', 'python', 'javascript', 'typescript', 'json', 'markdown', 'plaintext']),
  content: z.string().max(MAX_FILE_BYTES), readOnly: z.boolean(),
}).strict();

export const workspaceSchema = z.object({
  challengeId: z.string().min(1).max(64), challengeVersion: z.number().int().nonnegative(),
  files: z.array(file).max(MAX_FILES), openPaths: z.array(filePathSchema).max(MAX_FILES),
  activePath: filePathSchema.nullable(), updatedAt: z.string().datetime(),
}).strict().superRefine((ws, ctx) => {
  if (ws.files.length > MAX_FILES || ws.openPaths.length > MAX_FILES) return;
  const paths: string[] = [];
  const ids = new Set<string>();
  let bytes = 0;
  const encoder = new TextEncoder();
  const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
  for (const f of ws.files) {
    const check = validateNewPath(f.path, paths);
    if (!check.ok) issue(check.reason);
    if (ids.has(f.fileId)) issue('Duplicate file identity.');
    ids.add(f.fileId);
    paths.push(f.path);
    // PostgreSQL JSONB accepts Unicode text and cannot represent NUL or unpaired surrogates.
    if (f.content.includes('\0') || /[\uD800-\uDFFF]/u.test(f.content)) issue('Files must contain valid Unicode text without NUL.');
    const size = encoder.encode(f.content).length;
    if (size > MAX_FILE_BYTES) issue('A file exceeds 256 KiB.');
    bytes += size;
  }
  if (bytes > MAX_WORKSPACE_BYTES) issue('Workspace exceeds 1 MiB.');
  if (new Set(ws.openPaths).size !== ws.openPaths.length || ws.openPaths.some(p => !paths.includes(p)) ||
      (ws.activePath !== null && !ws.openPaths.includes(ws.activePath))) issue('Invalid workspace tabs.');
});

export const saveWorkspaceSchema = z.object({
  base: z.string().uuid(), revision: z.string().uuid(), workspace: workspaceSchema,
}).strict().refine(s => s.base !== s.revision, 'A save needs a new revision.');
export type WorkspaceWrite = z.infer<typeof saveWorkspaceSchema>;
export const workspaceRecordSchema = z.object({
  revision: z.string().uuid(), initial: z.boolean(), workspace: workspaceSchema,
}).strict();
export type WorkspaceRecord = z.infer<typeof workspaceRecordSchema>;
