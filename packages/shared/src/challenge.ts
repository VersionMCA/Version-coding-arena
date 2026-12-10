import type { Difficulty, Language } from './common';

export interface ChallengeFile {
  /** POSIX-style relative path, e.g. "src/utils/math.js". */
  path: string;
  language: Language;
  content: string;
  /** If false the participant can view but not modify the file. */
  editable: boolean;
}

/** Public sample test only. Hidden tests live server-side and never use this type. */
export interface ChallengeTestCase {
  id: string;
  name: string;
  input: string;
  expectedOutput: string;
}

export interface ChallengeRuntime {
  language: Language;
  /** Human-readable runtime, e.g. "g++ 13 (C++17)". */
  label: string;
  /** Path of the entry file shown in the UI. */
  entryFile: string;
}

export interface ChallengePermissions {
  canCreateFiles: boolean;
  canDeleteFiles: boolean;
  canRenameFiles: boolean;
}

export interface ChallengeSummary {
  id: string;
  slug: string;
  title: string;
  summary: string;
  difficulty: Difficulty;
  maxScore: number;
  runtime: ChallengeRuntime;
  tags: string[];
}

export interface Challenge extends ChallengeSummary {
  /** Markdown-lite description (paragraphs and fenced code only). */
  description: string;
  requirements: string[];
  instructions: string[];
  files: ChallengeFile[];
  samples: ChallengeTestCase[];
  permissions: ChallengePermissions;
  /** Incremented when organizers change starter files; used to detect stale local workspaces. */
  version: number;
}
