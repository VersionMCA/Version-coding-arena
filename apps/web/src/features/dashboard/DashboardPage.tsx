import { Link } from 'react-router-dom';
import { DifficultyChip } from '../../components/DifficultyChip';
import { formatDuration } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { useCountdown } from '../../lib/useCountdown';
import { useServices } from '../../services/ServicesContext';

export function DashboardPage() {
  const services = useServices();
  const challenges = useAsync(() => services.challenges.list(), []);
  const event = useAsync(() => services.event.getSession(), []);
  const score = useAsync(() => services.leaderboard.myScore(), []);
  const ai = useAsync(() => services.ai.getUsage(), []);
  const remaining = useCountdown(event.data?.endsAt, event.data?.serverTime);

  const scoreFor = (id: string) => score.data?.byChallenge.find((c) => c.challengeId === id);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <section aria-label="Event status" className="grid grid-cols-1 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-3">
        <Stat label="Time remaining" value={remaining === null ? '—' : formatDuration(remaining)} detail={event.data ? `Event is ${event.data.status}` : event.error ?? 'Loading…'} mono />
        <Stat label="Your score" value={score.data ? String(score.data.total) : '—'} detail={score.data ? `${score.data.solved} of ${score.data.byChallenge.length} solved` : score.error ?? 'Loading…'} />
        <Stat label="AI requests left" value={ai.data ? `${ai.data.remaining} / ${ai.data.budget}` : '—'} detail="Each assistant request uses one" />
      </section>

      <section aria-label="Challenges">
        <h2 className="mb-2 text-base font-semibold">Challenges</h2>
        {challenges.loading && <p className="text-sm text-dim">Loading challenges…</p>}
        {challenges.error && (
          <p role="alert" className="text-sm text-bad">
            {challenges.error} <button className="underline" onClick={challenges.reload}>Retry</button>
          </p>
        )}
        {challenges.data && (
          <div className="overflow-x-auto rounded border border-line">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line bg-panel text-xs text-dim">
                <tr>
                  <th className="px-3 py-2 font-semibold">Challenge</th>
                  <th className="px-3 py-2 font-semibold">Difficulty</th>
                  <th className="px-3 py-2 font-semibold">Runtime</th>
                  <th className="px-3 py-2 text-right font-semibold">Your score</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {challenges.data.map((c) => {
                  const s = scoreFor(c.id);
                  return (
                    <tr key={c.id} className="border-b border-line last:border-0 hover:bg-panel/60">
                      <td className="px-3 py-2">
                        <div className="font-medium">{c.title}</div>
                        <div className="text-xs text-dim">{c.summary}</div>
                      </td>
                      <td className="px-3 py-2"><DifficultyChip difficulty={c.difficulty} /></td>
                      <td className="px-3 py-2 text-dim">{c.runtime.label}</td>
                      <td className="px-3 py-2 text-right font-mono">{s ? s.score : 0} / {c.maxScore}</td>
                      <td className="px-3 py-2 text-right">
                        <Link className="btn btn-primary" to={`/challenges/${c.id}`}>Open</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, detail, mono }: { label: string; value: string; detail: string; mono?: boolean }) {
  return (
    <div className="bg-panel px-4 py-3">
      <div className="text-xs text-dim">{label}</div>
      <div className={`mt-0.5 text-2xl font-semibold ${mono ? 'font-mono tabular-nums' : ''}`}>{value}</div>
      <div className="text-xs text-faint">{detail}</div>
    </div>
  );
}
