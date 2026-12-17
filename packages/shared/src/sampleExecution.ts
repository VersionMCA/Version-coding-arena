import { z } from 'zod';
import { executionRequestSchema, submitRequestSchema, filePathSchema, MAX_FILE_BYTES } from './schemas';
import { validateNewPath } from './paths';
import type { ExecutionResult } from './execution';

export const sampleExecutionSchema = executionRequestSchema.strict().superRefine((request, ctx) => {
  if (request.files.length > 50) return;
  const paths: string[] = [];
  let total = 0;
  for (const file of request.files) {
    const check = validateNewPath(file.path, paths);
    if (!check.ok) ctx.addIssue({ code: 'custom', message: check.reason });
    paths.push(file.path);
    const bytes = new TextEncoder().encode(file.content).length;
    total += bytes;
    if (bytes > MAX_FILE_BYTES) ctx.addIssue({ code: 'custom', message: 'File exceeds 256 KiB.' });
  }
  if (total > 1024 * 1024) ctx.addIssue({ code: 'custom', message: 'Workspace exceeds 1 MiB.' });
});
export const executionParamsSchema = z.object({ id: z.string().uuid() });
export const sampleJobSchema = z.object({
  executionId: z.string().uuid(), participantId: z.string().min(1),
  request: sampleExecutionSchema,
  runtime: z.enum(['cpp', 'python', 'javascript']),
  entryFile: filePathSchema,
  samples: z.array(z.object({ id: z.string(), name: z.string(), input: z.string().max(65536), expectedOutput: z.string().max(65536) })).max(20),
});
export type SampleJob = z.infer<typeof sampleJobSchema>;
export type ExecutionProgress = { status: 'queued' | 'running' };
export type ExecutionResponse = ExecutionResult | ExecutionProgress;
// Laptop measurements need more than five minutes to drain a 150-participant burst.
export const EXECUTION_QUEUE_WAIT_MS = 10 * 60 * 1000;
export const EXECUTION_RUN_BUDGET_MS = 4 * 60 * 1000;
export const EXECUTION_LEASE_MS = EXECUTION_QUEUE_WAIT_MS + EXECUTION_RUN_BUDGET_MS;

export const officialSubmitSchema = submitRequestSchema.strict().superRefine((request, ctx) => {
  const parsed = sampleExecutionSchema.safeParse({ challengeId: request.challengeId, mode: 'sample', files: request.files });
  if (!parsed.success) for (const issue of parsed.error.issues) ctx.addIssue(issue);
});
export const submissionParamsSchema = z.object({ id: z.string().min(1).max(64) });
export const officialJudgeJobSchema = z.object({
  kind: z.literal('submission'), executionId: z.string().uuid(), participantId: z.string().min(1),
  submissionId: z.string().min(1).max(64),
}).strict();
export type OfficialJudgeJob = z.infer<typeof officialJudgeJobSchema>;
export type JudgeJob = SampleJob | OfficialJudgeJob;
