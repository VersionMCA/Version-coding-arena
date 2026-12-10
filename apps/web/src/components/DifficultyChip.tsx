import type { Difficulty } from '@arena/shared';

const TONE: Record<Difficulty, string> = {
  easy: 'text-ok border-ok/40',
  medium: 'text-warn border-warn/40',
  hard: 'text-bad border-bad/40',
};

export function DifficultyChip({ difficulty }: { difficulty: Difficulty }) {
  return <span className={`chip ${TONE[difficulty]}`}>{difficulty}</span>;
}
