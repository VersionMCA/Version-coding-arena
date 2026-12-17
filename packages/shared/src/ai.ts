export interface AIUsage {
  used: number;
  budget: number;
  remaining: number;
  enabled?: boolean;
  reason?: string;
}

export const AI_MODES = ['syntax', 'explain', 'debug', 'hint', 'optimize', 'review'] as const;
export type AIMode = typeof AI_MODES[number];
export interface AIReference { title: string; url: string }
export interface AIJob {
  id: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  message: string;
  error?: string;
  context: string[];
  references: AIReference[];
  usage: AIUsage;
}
export interface AIConversation { messages: AIMessage[]; activeRequestId?: string; usage: AIUsage }
export interface AISettings { enabled: boolean; proctored: boolean; budget: number; globallyEnabled: boolean }

export interface AIPatchEdit {
  /** 1-based inclusive line range in the file as sent in the request. */
  startLine: number;
  endLine: number;
  replacement: string;
}

export interface AIPatch {
  id: string;
  path: string;
  description: string;
  edits: AIPatchEdit[];
}

export interface AIResponse {
  id: string;
  message: string;
  patches: AIPatch[];
  usage: AIUsage;
}

export type AIMessageRole = 'user' | 'assistant';

export interface AIMessage {
  id: string;
  role: AIMessageRole;
  content: string;
  createdAt: string;
  patches?: AIPatch[];
  /** Set when the request failed so the UI can render an error bubble. */
  error?: string;
  context?: string[];
  references?: AIReference[];
}
