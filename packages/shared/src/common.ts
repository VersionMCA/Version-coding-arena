/** Contract version. Bump on any breaking change and record it in docs/API_CONTRACTS.md. */
export const API_VERSION = 'v1' as const;
export const API_PREFIX = `/api/${API_VERSION}` as const;

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'AI_BUDGET_EXHAUSTED'
  | 'EVENT_NOT_LIVE'
  | 'NOT_IMPLEMENTED'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  /** Field-level details for VALIDATION_ERROR. Never contains secrets or stack traces. */
  details?: Array<{ path: string; message: string }>;
  requestId?: string;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface PageInfo {
  page: number;
  pageSize: number;
  total: number;
}

export interface Paginated<T> {
  items: T[];
  pageInfo: PageInfo;
}

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 25;

export type Language = 'cpp' | 'python' | 'javascript' | 'typescript' | 'json' | 'markdown' | 'plaintext';
export type Difficulty = 'easy' | 'medium' | 'hard';
