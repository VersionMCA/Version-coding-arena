import { useState } from 'react';
import { formatRelative } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { useServices } from '../../services/ServicesContext';
import { useSession } from '../auth/AuthProvider';

const PAGE_SIZE = 25;

export function LeaderboardPage() {
  const services = useServices();
  const session = useSession();
  const [page, setPage] = useState(1);
  const board = useAsync(() => services.leaderboard.list(page, PAGE_SIZE), [page]);
  const total = board.data?.pageInfo.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-4xl space-y-3 p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-semibold">Leaderboard</h2>
        <p className="text-xs text-dim">Best judged score per challenge</p>
      </div>
      {board.loading && <p className="text-sm text-dim">Loading…</p>}
      {board.error && <p role="alert" className="text-sm text-bad">{board.error} <button className="underline" onClick={board.reload}>Retry</button></p>}
      {board.data?.items.length === 0 && <p>No participants are available yet.</p>}
      {board.data && (
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="border-b border-line bg-panel text-xs text-dim">
              <tr>
                <th className="w-14 px-3 py-2 font-semibold">Rank</th>
                <th className="px-3 py-2 font-semibold">Participant</th>
                <th className="px-3 py-2 font-semibold">Team</th>
                <th className="px-3 py-2 text-right font-semibold">Solved</th>
                <th className="px-3 py-2 text-right font-semibold">Score</th>
                <th className="px-3 py-2 text-right font-semibold">Last score</th>
              </tr>
            </thead>
            <tbody>
              {board.data.items.map((e) => (
                <tr key={e.participantId} className={`border-b border-line last:border-0 ${e.participantId === session.participant.id ? 'bg-accent/10' : ''}`}>
                  <td className="px-3 py-1.5 font-mono">{e.rank}</td>
                  <td className="px-3 py-1.5">{e.displayName}{e.participantId === session.participant.id && <span className="ml-2 text-xs text-accent">you</span>}</td>
                  <td className="px-3 py-1.5 text-dim">{e.teamName ?? '—'}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{e.solved}</td>
                  <td className="px-3 py-1.5 text-right font-mono font-semibold">{e.totalScore}</td>
                  <td className="px-3 py-1.5 text-right text-xs text-dim">{e.lastScoredAt ? formatRelative(e.lastScoredAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <button className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="text-dim">Page {page} of {pages}</span>
          <button className="btn" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
