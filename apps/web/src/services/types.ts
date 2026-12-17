import type {
  AIRequest,
  AIUsage,
  AIJob, AIConversation, AIConversationQuery, AISettings,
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
import type { AdminEvent, AdminQuestion, AdminQuestionInput, AdminQuestionSummary, AdminParticipantTimers, AdminTimerReset } from '@arena/shared/admin';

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
  enter(displayName: string, registrationId: string): Promise<AuthSession>;
  adminLogin(username: string, password: string): Promise<AuthSession>;
  login(registrationId: string): Promise<AuthSession>;
  logout(): Promise<void>;
  /** Returns the persisted session if still valid, else null. */
  restore(): AuthSession | null | Promise<AuthSession | null>;
  onSignedOut?(listener: () => void): () => void;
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
  ask(request: AIRequest): Promise<AIJob>;
  getUsage(): Promise<AIUsage>;
  conversation(query: AIConversationQuery): Promise<AIConversation>;
  clear(query: AIConversationQuery): Promise<AIConversation>;
  follow(id: string, update: (job: AIJob) => void, signal: AbortSignal): Promise<AIJob>;
  cancel(id: string): Promise<AIJob>;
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
  pending?(): boolean;
  detach?(): void;
  clear?(participantId: string, challengeId: string): Promise<void>;
}

export interface Services {
  admin: {
    aiSettings(eventId: string): Promise<AISettings>;
    configureAI(eventId: string, settings: Omit<AISettings, 'globallyEnabled'>): Promise<AISettings>;
    events(): Promise<AdminEvent[]>;
    questions(eventId: string, page: number, deleted?: boolean): Promise<Paginated<AdminQuestionSummary>>;
    getQuestion(id: string): Promise<AdminQuestion>;
    createQuestion(question: AdminQuestionInput): Promise<AdminQuestion>;
    updateQuestion(id: string, version: number, question: AdminQuestionInput): Promise<AdminQuestion>;
    publishQuestion(id: string, version: number, published: boolean): Promise<AdminQuestion>;
    deleteQuestion(id: string, version: number): Promise<AdminQuestion>;
    restoreQuestion(id: string, version: number): Promise<AdminQuestion>;
    participantTimers(eventId: string, page: number): Promise<AdminParticipantTimers>;
    resetTimer(eventId: string, participantId?: string): Promise<AdminTimerReset>;
  };
  auth: AuthService;
  challenges: ChallengeRepository;
  event: EventService;
  execution: ExecutionService;
  ai: AIService;
  submissions: SubmissionService;
  leaderboard: LeaderboardService;
  workspaceStorage(participantId: string, eventId: string, challengeId: string): WorkspaceStorage;
}
