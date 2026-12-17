import { z } from 'zod';
import { validateNewPath, MAX_FILES } from './paths';
import { AI_MODES } from './ai';

/** Registration IDs look like "VAI-1001". Keep in sync with docs/API_CONTRACTS.md. */
export const registrationIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,23}$/, 'Registration ID must be 3-24 letters, digits or hyphens.');

export const loginRequestSchema = z.object({ registrationId: registrationIdSchema });
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export const participantNameSchema = z.string().trim().min(2, 'Enter your name using at least 2 characters.').max(80)
  .refine(value => Array.from(value).every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127), 'Enter a readable name.');
export const participantEntrySchema = z.object({
  displayName: participantNameSchema,
  registrationId: registrationIdSchema,
  entryKey: z.string().regex(/^[a-f0-9]{64}$/, 'A browser recovery key is required.'),
}).strict();
export type ParticipantEntryRequest = z.infer<typeof participantEntrySchema>;
export const adminLoginSchema = z.object({ username: z.string().trim().min(1).max(80), password: z.string().min(1).max(256) }).strict();
export type AdminLoginRequest = z.infer<typeof adminLoginSchema>;

export const challengeParamsSchema = z.object({ id: z.string().min(1).max(64) });

export const filePathSchema = z.string().refine(path => validateNewPath(path, []).ok, 'Invalid file path.');

export const MAX_FILE_BYTES = 256 * 1024;
export const MAX_FILES_PER_REQUEST = MAX_FILES;

export const executionFileSchema = z.object({
  path: filePathSchema,
  content: z.string().max(MAX_FILE_BYTES),
});

export const executionRequestSchema = z.object({
  challengeId: z.string().min(1).max(64),
  mode: z.enum(['compile', 'sample']),
  files: z.array(executionFileSchema).min(1).max(MAX_FILES_PER_REQUEST),
});
export type ExecutionRequest = z.infer<typeof executionRequestSchema>;

export const submitRequestSchema = z.object({
  requestId: z.string().uuid().optional(),
  challengeId: z.string().min(1).max(64),
  files: z.array(executionFileSchema).min(1).max(MAX_FILES_PER_REQUEST),
});
export type SubmitRequest = z.infer<typeof submitRequestSchema>;

export const MAX_AI_PROMPT_CHARS = 4000;

export const aiRequestSchema = z.object({
  requestId: z.string().uuid(),
  challengeId: z.string().min(1).max(64),
  mode: z.enum(AI_MODES),
  prompt: z.string().trim().min(1).max(MAX_AI_PROMPT_CHARS),
  activePath: filePathSchema.nullable(),
  context: z.array(executionFileSchema.strict()).max(MAX_FILES),
  executionId: z.string().uuid().optional(),
}).strict().superRefine((request, ctx) => {
  if (['syntax', 'explain'].includes(request.mode) && (request.context.length || request.activePath || request.executionId)) {
    ctx.addIssue({ code: 'custom', message: 'This mode cannot receive workspace or execution context.' });
  }
  const paths: string[] = [];
  let bytes = 0;
  for (const file of request.context) {
    if (!validateNewPath(file.path, paths).ok) ctx.addIssue({ code: 'custom', message: 'Invalid or duplicate workspace path.' });
    paths.push(file.path);
    const fileBytes = new TextEncoder().encode(file.content).length;
    bytes += fileBytes;
    if (fileBytes > MAX_FILE_BYTES) ctx.addIssue({ code: 'custom', message: 'File exceeds 256 KiB.' });
  }
  if (bytes > 1024 * 1024) ctx.addIssue({ code: 'custom', message: 'Workspace exceeds 1 MiB.' });
  if (request.executionId && !['debug', 'optimize'].includes(request.mode)) ctx.addIssue({ code: 'custom', message: 'Execution context is not allowed in this mode.' });
});
export type AIRequest = z.infer<typeof aiRequestSchema>;
export const aiConversationQuerySchema = z.object({ challengeId: z.string().min(1).max(64), mode: z.enum(AI_MODES) }).strict();
export type AIConversationQuery = z.infer<typeof aiConversationQuerySchema>;
export const aiSettingsSchema = z.object({ enabled: z.boolean(), proctored: z.boolean(), budget: z.number().int().min(0).max(500) }).strict();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
