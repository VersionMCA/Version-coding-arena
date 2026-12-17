import { ServiceError, type SubmissionService } from '../../services/types';
import type { Submission } from '@arena/shared';

export type SubmitOutcome = { ok: true; submissionId: string; submission: Submission } | { ok: false; message: string };

/** Saves nothing itself: the caller passes files already flushed from the editor. */
export async function submitSolution(
  submissions: SubmissionService,
  challengeId: string,
  files: Array<{ path: string; content: string }>,
): Promise<SubmitOutcome> {
  try {
    const submission = await submissions.submit({ challengeId, files });
    return { ok: true, submissionId: submission.id, submission };
  } catch (error) {
    if (error instanceof ServiceError || error instanceof Error) return { ok: false, message: error.message };
    return { ok: false, message: 'The submission failed unexpectedly.' };
  }
}
