import { useEffect, useState } from 'react';
import type { ParticipantTimer } from '@arena/shared';
import { useServices } from '../../services/ServicesContext';
import { useAsync } from '../../lib/useAsync';
import { useCountdown } from '../../lib/useCountdown';
import { formatDuration } from '../../lib/time';
import { AISettingsPanel } from './AISettingsPanel';

export function ParticipantTimers({ eventId }: { eventId: string }) {
  const { admin } = useServices();
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useAsync(() => admin.participantTimers(eventId, page), [admin, eventId, page]);
  const reload = list.reload;
  useEffect(() => { const interval = setInterval(reload, 15000); return () => clearInterval(interval); }, [reload]);
  const reset = async (participant?: { id: string; displayName: string }) => {
    if (busy || !window.confirm(participant ? `Give ${participant.displayName} a fresh hour? Code and scores are preserved.` :
      'Reset all started participant timers to one fresh hour now? Code and scores are preserved. Unstarted users keep a full hour at first login.')) return;
    setBusy(participant?.id ?? 'all'); setError(null); setNotice(null);
    try {
      const result = await admin.resetTimer(eventId, participant?.id);
      setNotice(result.updated ? `${result.updated} timer${result.updated === 1 ? '' : 's'} restarted with one hour remaining.` : 'No started timer to reset. A full hour begins at first login.');
      reload();
    } catch (issue) { setError(issue instanceof Error ? issue.message : 'The timer reset failed.'); }
    finally { setBusy(null); }
  };
  const pages = Math.max(1, Math.ceil((list.data?.pageInfo.total ?? 0) / 50));
  return <section aria-label="Participant timers" className="space-y-3">
    <AISettingsPanel eventId={eventId} />
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="font-semibold">Participant timers</h3>
        <p className="text-xs text-dim">One hour from first login. Refreshing or signing in again keeps the same deadline.</p></div>
      <button className="btn btn-danger" disabled={!!busy || !list.data?.items.length} onClick={() => void reset()}>Reset all timers</button>
    </div>
    {(error || list.error) && <p role="alert" className="text-sm text-bad">{error ?? list.error} <button className="btn" onClick={reload}>Retry</button></p>}
    {notice && <p role="status" className="text-sm text-ok">{notice}</p>}
    {list.loading && !list.data && <p role="status">Loading participants…</p>}
    {list.data?.items.length === 0 && <p>No participants found.</p>}
    {!!list.data?.items.length && <div className="overflow-auto rounded border border-line">
      <table className="w-full min-w-[620px] text-left text-sm">
        <thead className="bg-panel text-xs text-dim"><tr>
          {['Participant', 'Status', 'Time remaining', 'Started (IST)', ''].map((label, index) => <th key={index} className="px-3 py-2">{label}</th>)}
        </tr></thead>
        <tbody>{list.data.items.map(participant => <tr key={participant.id} className="border-t border-line">
          <td className="px-3 py-2"><span className="block font-medium">{participant.displayName}</span><span className="font-mono text-xs text-dim">{participant.registrationId}</span></td>
          <td className="px-3 py-2">{!participant.isActive ? 'Inactive' : participant.status.replace('_', ' ')}</td>
          <td className="px-3 py-2 font-mono"><Remaining timer={participant.timer} serverTime={list.data!.serverTime} /></td>
          <td className="px-3 py-2 text-xs text-dim">{participant.timer ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(participant.timer.startedAt)) : '—'}</td>
          <td className="px-3 py-2"><button className="btn" disabled={!!busy || !participant.isActive} aria-label={`Reset timer for ${participant.displayName}`}
            onClick={() => void reset(participant)}>{busy === participant.id ? 'Resetting…' : 'Reset timer'}</button></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {pages > 1 && <div className="flex items-center gap-3 text-xs">
      <button className="btn" disabled={page <= 1 || list.loading || !!busy} onClick={() => setPage(value => value - 1)}>Previous participants</button>
      <span>{page}/{pages}</span>
      <button className="btn" disabled={page >= pages || list.loading || !!busy} onClick={() => setPage(value => value + 1)}>Next participants</button>
    </div>}
  </section>;
}

function Remaining({ timer, serverTime }: { timer: ParticipantTimer | null; serverTime: string }) {
  const remaining = useCountdown(timer?.endsAt, serverTime);
  return <>{remaining === null ? '1 hour on login' : formatDuration(remaining)}</>;
}
