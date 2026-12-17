import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SubmissionResult } from './SubmissionResult';
import { formatRelative } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { useServices } from '../../services/ServicesContext';

export function SubmissionsPage() {
  const { submissionId } = useParams();
  const services = useServices();
  const list = useAsync(() => services.submissions.list(), []);
  const challenges = useAsync(() => services.challenges.list(), []);
  const title = (id: string) => challenges.data?.find((c) => c.id === id)?.title ?? id;
  const detail = useAsync(() => submissionId ? services.submissions.get(submissionId) : Promise.resolve(null), [submissionId]);
  const selected = detail.data?.id === submissionId ? detail.data : null;
  const pending = list.data?.some(s => s.status === 'queued' || s.status === 'judging') ||
    selected?.status === 'queued' || selected?.status === 'judging';
  const reloadList = list.reload;
  const reloadDetail = detail.reload;
  useEffect(() => {
    if (!pending || list.loading || detail.loading) return;
    const timer = setTimeout(() => { reloadList(); reloadDetail(); }, 1500);
    return () => clearTimeout(timer);
  }, [pending, list.loading, detail.loading, reloadList, reloadDetail]);

  return (
    <div className="mx-auto grid max-w-5xl gap-4 p-4 md:grid-cols-[18rem_1fr]">
      <section aria-label="Submission history">
        <h2 className="mb-2 text-base font-semibold">Submissions</h2>
        {list.loading && !list.data && <p className="text-sm text-dim">Loading…</p>}
        {list.error && <p role="alert" className="text-sm text-bad">{list.error} <button className="underline" onClick={list.reload}>Retry</button></p>}
        {list.data && list.data.length === 0 && (
          <p className="text-sm text-dim">You have not submitted anything yet. Open a challenge and use Submit when ready.</p>
        )}
        <ul className="space-y-1.5">
          {list.data?.map((s) => (
            <li key={s.id}>
              <Link
                to={`/submissions/${s.id}`}
                className={`block rounded border px-3 py-2 text-sm ${s.id === submissionId ? 'border-accent/60 bg-accent/10' : 'border-line bg-panel hover:border-faint'}`}
              >
                <div className="font-medium">{title(s.challengeId)}</div>
                <div className="flex justify-between text-xs text-dim">
                  <span>{formatRelative(s.submittedAt)}</span>
                  <span className="font-mono">{s.score ?? '—'} / {s.maxScore}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Submission details" className="min-w-0">
        {!submissionId && list.data && list.data.length > 0 && <p className="mt-8 text-sm text-dim">Select a submission to see its test results.</p>}
        {submissionId && detail.loading && !selected && <p>Loading submission…</p>}
        {detail.error && <p role="alert" className="text-sm text-bad">{detail.error} <button className="underline" onClick={detail.reload}>Retry</button></p>}
        {selected && <SubmissionResult submission={selected} title={title(selected.challengeId)} />}
      </section>
    </div>
  );
}
