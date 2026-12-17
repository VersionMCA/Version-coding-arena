// Admin-only entry point. Never re-export this from the participant contracts in index.ts.
// Schemas contain no judge fixtures; actual private values require an authenticated admin API call.
import { z } from 'zod';
import { filePathSchema, MAX_FILE_BYTES, paginationQuerySchema } from './schemas';
import { validateNewPath } from './paths';
import type { Paginated } from './common';
import type { ParticipantTimer } from './participant';

export const adminQuestionSchema = z.object({
  eventId: z.string().min(1).max(64), slug: z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(160), summary: z.string().max(500), description: z.string().max(50000),
  requirements: z.array(z.string().max(2000)).max(50), instructions: z.array(z.string().max(2000)).max(50),
  tags: z.array(z.string().trim().min(1).max(40)).max(20), difficulty: z.enum(['easy', 'medium', 'hard']),
  maxScore: z.number().int().min(1).max(1000000), runtime: z.enum(['cpp', 'python', 'javascript']), entryFile: filePathSchema,
  permissions: z.object({ canCreateFiles: z.boolean(), canRenameFiles: z.boolean(), canDeleteFiles: z.boolean() }).strict(),
  files: z.array(z.object({ path: filePathSchema, content: z.string().max(MAX_FILE_BYTES),
    language: z.enum(['cpp', 'python', 'javascript', 'typescript', 'json', 'markdown', 'plaintext']), editable: z.boolean() }).strict()).min(1).max(50),
  testCases: z.array(z.object({ id: z.string().min(1).max(100).optional(), name: z.string().trim().min(1).max(160),
    input: z.string().max(4 * 1024 * 1024), expectedOutput: z.string().max(65536), isPublic: z.boolean(),
    weight: z.number().int().min(1).max(1000000) }).strict()).max(100),
}).strict().superRefine((question, ctx) => {
  const paths: string[] = [];
  let fileBytes = 0, caseBytes = 0;
  for (const [i, file] of question.files.entries()) {
    const check = validateNewPath(file.path, paths);
    if (!check.ok) ctx.addIssue({ code: 'custom', path: ['files', i, 'path'], message: check.reason });
    paths.push(file.path);
    const bytes = new TextEncoder().encode(file.content).length;
    fileBytes += bytes;
    if (bytes > MAX_FILE_BYTES) ctx.addIssue({ code: 'custom', path: ['files', i, 'content'], message: 'File exceeds 256 KiB.' });
  }
  if (fileBytes > 1024 * 1024) ctx.addIssue({ code: 'custom', path: ['files'], message: 'Starter files exceed 1 MiB.' });
  if (!paths.includes(question.entryFile)) ctx.addIssue({ code: 'custom', path: ['entryFile'], message: 'Entry file must exist in starter files.' });
  const extensions = { cpp: /\.(cpp|cc|cxx)$/, python: /\.py$/, javascript: /\.(js|cjs|mjs)$/ };
  if (!extensions[question.runtime].test(question.entryFile)) ctx.addIssue({ code: 'custom', path: ['entryFile'], message: 'Entry file extension does not match the runtime.' });
  const ids = new Set<string>();
  for (const [i, test] of question.testCases.entries()) {
    const inputBytes = new TextEncoder().encode(test.input).length;
    const outputBytes = new TextEncoder().encode(test.expectedOutput).length;
    caseBytes += inputBytes + outputBytes;
    if (inputBytes > (test.isPublic ? 65536 : 4 * 1024 * 1024) || outputBytes > 65536) {
      ctx.addIssue({ code: 'custom', path: ['testCases', i], message: 'Public input/output limit is 64 KiB; hidden input limit is 4 MiB.' });
    }
    if (test.id && ids.has(test.id)) ctx.addIssue({ code: 'custom', path: ['testCases', i, 'id'], message: 'Duplicate test case ID.' });
    if (test.id) ids.add(test.id);
  }
  if (caseBytes > 8 * 1024 * 1024) ctx.addIssue({ code: 'custom', path: ['testCases'], message: 'Test data exceeds 8 MiB.' });
  if (question.testCases.filter(test => test.isPublic).length > 20) ctx.addIssue({ code: 'custom', path: ['testCases'], message: 'At most 20 public samples are supported.' });
});
export type AdminQuestionInput = z.infer<typeof adminQuestionSchema>;
export const adminQuestionUpdateSchema = z.object({ version: z.number().int().positive(), question: adminQuestionSchema }).strict();
export const adminPublishSchema = z.object({ published: z.boolean(), version: z.number().int().positive() }).strict();
export const adminQuestionListSchema = paginationQuerySchema.extend({ eventId: z.string().min(1).max(64).optional(),
  deleted: z.enum(['true', 'false']).default('false').transform(value => value === 'true') });
export type AdminQuestionListQuery = z.infer<typeof adminQuestionListSchema>;
export interface AdminQuestion extends AdminQuestionInput { id: string; version: number; published: boolean; locked: boolean; deleted?: boolean }
export interface AdminQuestionSummary {
  id: string; eventId: string; title: string; slug: string; runtime: string; version: number; published: boolean;
  publicTests: number; hiddenTests: number; locked: boolean;
  deleted?: boolean;
}
export interface AdminEvent { id: string; name: string; startsAt: string; endsAt: string; status: string }
export const adminVersionSchema = z.object({ version: z.number().int().positive() }).strict();
export const adminEventParamsSchema = z.object({ eventId: z.string().min(1).max(100) }).strict();
export const adminParticipantParamsSchema = adminEventParamsSchema.extend({ participantId: z.string().min(1).max(100) });
export const adminTimerListSchema = paginationQuerySchema;
export type AdminTimerListQuery = z.infer<typeof adminTimerListSchema>;
export const adminResetTimerSchema = z.object({ confirm: z.literal(true) }).strict();
export interface AdminParticipantTiming {
  id: string; registrationId: string; displayName: string; isActive: boolean;
  status: 'not_started' | 'running' | 'expired'; timer: ParticipantTimer | null;
}
export interface AdminParticipantTimers extends Paginated<AdminParticipantTiming> { serverTime: string }
export interface AdminTimerReset { updated: number; serverTime: string }
