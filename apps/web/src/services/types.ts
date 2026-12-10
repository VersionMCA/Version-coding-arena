import type {
  AIRequest,
  AIResponse,
  AIUsage,
  AuthSession,
  Challenge,
  ChallengeSummary,
  EditorWorkspace,
  ErrorCode,
  EventSession,
  ExecutionRequest,
  ExecutionResult,
  LeaderboardEntry,
  Paginated,
  Score,
  SubmitRequest,
  Submission,
} from '@arena/shared';

/** Thrown by every service adapter so UI code handles one error shape regardless of transport. */
export class ServiceError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export interface AuthService {
  login(registrationId: string): Promise<AuthSession>;
  logout(): Promise<void>;
  /** Returns the persisted session if still valid, else null. */
  restore(): AuthSession | null;
}

export interface ChallengeRepository {
  list(): Promise<ChallengeSummary[]>;
  get(challengeId: string): Promise<Challenge>;
}

export interface EventService {
  getSession(): Promise<EventSession>;
}

export interface ExecutionService {
  run(request: ExecutionRequest): Promise<ExecutionResult>;
}

export interface AIService {
  ask(request: AIRequest): Promise<AIResponse>;
  getUsage(): Promise<AIUsage>;
}

export interface SubmissionService {
  submit(request: SubmitRequest): Promise<Submission>;
  list(): Promise<Submission[]>;
  get(submissionId: string): Promise<Submission>;
}

export interface LeaderboardService {
  list(page: number, pageSize: number): Promise<Paginated<LeaderboardEntry>>;
  myScore(): Promise<Score>;
}

/** Local workspace persistence. A backend-backed adapter can implement the same interface. */
export interface WorkspaceStorage {
  load(participantId: string, challengeId: string): Promise<EditorWorkspace | null>;
  save(participantId: string, workspace: EditorWorkspace): Promise<void>;
  clear(participantId: string, challengeId: string): Promise<void>;
}

export interface Services {
  auth: AuthService;
  challenges: ChallengeRepository;
  event: EventService;
  execution: ExecutionService;
  ai: AIService;
  submissions: SubmissionService;
  leaderboard: LeaderboardService;
  workspaceStorage: WorkspaceStorage;
}
