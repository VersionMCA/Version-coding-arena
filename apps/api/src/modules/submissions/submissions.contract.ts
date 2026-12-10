import type { Paginated, PaginationQuery, SubmitRequest, Submission } from '@arena/shared';

export interface SubmissionsService {
  submit(participantId: string, request: SubmitRequest): Promise<Submission>;
  list(participantId: string, query: PaginationQuery): Promise<Paginated<Submission>>;
  /** Hidden test results are returned anonymised (no input / expected output). */
  get(participantId: string, submissionId: string): Promise<Submission>;
}
