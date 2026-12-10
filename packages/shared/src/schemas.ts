import { z } from 'zod';

/** Registration IDs look like "VAI-1001". Keep in sync with docs/API_CONTRACTS.md. */
export const registrationIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,23}$/, 'Registration ID must be 3-24 letters, digits or hyphens.');

export const loginRequestSchema = z.object({ registrationId: registrationIdSchema });
export type LoginRequest = z.infer<typeof loginRequestSchema>;

const filePathSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^(?!\/)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._\-/]+$/, 'Invalid file path.');

export const MAX_FILE_BYTES = 256 * 1024;
export const MAX_FILES_PER_REQUEST = 50;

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
  challengeId: z.string().min(1).max(64),
  files: z.array(executionFileSchema).min(1).max(MAX_FILES_PER_REQUEST),
});
export type SubmitRequest = z.infer<typeof submitRequestSchema>;

export const MAX_AI_PROMPT_CHARS = 4000;

export const aiRequestSchema = z.object({
  challengeId: z.string().min(1).max(64),
  prompt: z.string().trim().min(1).max(MAX_AI_PROMPT_CHARS),
  activePath: z.string().max(200).nullable(),
  /** Files the participant chose to share as context. */
  context: z.array(executionFileSchema).max(10),
  /** Ask the assistant to return structured patches. */
  wantsPatch: z.boolean().default(false),
});
export type AIRequest = z.infer<typeof aiRequestSchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
