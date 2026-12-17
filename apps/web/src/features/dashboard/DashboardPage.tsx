import { Link } from 'react-router-dom';
import { DifficultyChip } from '../../components/DifficultyChip';
import { formatDuration } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { useCountdown } from '../../lib/useCountdown';
import { useServices } from '../../services/ServicesContext';
import { useCompetitionSession } from '../../lib/useCompetitionSession';
import { useSession } from '../auth/AuthProvider';

export function DashboardPage() {
  const services = useServices();
  const challenges = useAsync(() => services.challenges.list(), []);
  const score = useAsync(() => services.leaderboard.myScore(), []);
  const event = useCompetitionSession();
  const session = useSession();
  const remaining = useCountdown(event.data?.timingMode === 'participant' ? event.data.timer?.endsAt : event.data?.endsAt, event.data?.serverTime);
  const admin = session.participant.role === 'admin';

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <section aria-label="Event status" className="grid grid-cols-1 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-3">
        <Stat label={admin ? 'Participant time limit' : 'Time remaining'} value={admin ? '1 hour' : remaining === null ? '—' : formatDuration(remaining)}
          detail={event.data ? (admin ? 'Starts at each participant’s first login' : `Arena is ${event.data.status}`) : event.error ?? 'Loading…'} mono />
        <Stat label="Your score" value={score.data ? String(score.data.total) : '—'} detail={score.error ?? (score.loading ? 'Loading…' : 'Best judged score per challenge')} />
        <Stat label="AI request budget" value={event.data ? String(event.data.aiBudgetPerParticipant) : '—'} detail="Per participant for this event" />
      </section>

      {score.error && <p role="alert">{score.error} <button className="underline" onClick={score.reload}>Retry score</button></p>}
      {event.error && <p role="alert">{event.error} <button className="underline" onClick={event.reload}>Retry</button></p>}
      <section aria-label="Challenges">
        <h2 className="mb-2 text-base font-semibold">Challenges</h2>
        {challenges.loading && <p className="text-sm text-dim">Loading challenges…</p>}
        {challenges.error && (
          <p role="alert" className="text-sm text-bad">
            {challenges.error} <button className="underline" onClick={challenges.reload}>Retry</button>
          </p>
        )}
        {challenges.data?.length === 0 && <p className="text-sm text-dim">No published challenges yet.</p>}
        {!!challenges.data?.length && (
          <div className="overflow-x-auto rounded border border-line">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line bg-panel text-xs text-dim">
                <tr>
                  <th className="px-3 py-2 font-semibold">Challenge</th>
                  <th className="px-3 py-2 font-semibold">Difficulty</th>
                  <th className="px-3 py-2 font-semibold">Runtime</th>
                  <th className="px-3 py-2 text-right font-semibold">Max score</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {challenges.data.map((c) => {
                  return (
                    <tr key={c.id} className="border-b border-line last:border-0 hover:bg-panel/60">
                      <td className="px-3 py-2">
                        <div className="font-medium">{c.title}</div>
                        <div className="text-xs text-dim">{c.summary}</div>
                      </td>
                      <td className="px-3 py-2"><DifficultyChip difficulty={c.difficulty} /></td>
                      <td className="px-3 py-2 text-dim">{c.runtime.label}</td>
                      <td className="px-3 py-2 text-right font-mono">{c.maxScore}</td>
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
