export interface AIUsage {
  used: number;
  budget: number;
  remaining: number;
}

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
}
