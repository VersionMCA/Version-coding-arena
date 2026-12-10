import { Link, useParams } from 'react-router-dom';
import type { Submission, TestResult } from '@arena/shared';
import { formatRelative } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { useServices } from '../../services/ServicesContext';

const TEST_TONE: Record<TestResult['status'], string> = {
  passed: 'text-ok',
  failed: 'text-bad',
  error: 'text-bad',
  timeout: 'text-warn',
};

export function SubmissionsPage() {
  const { submissionId } = useParams();
  const services = useServices();
  const list = useAsync(() => services.submissions.list(), []);
  const challenges = useAsync(() => services.challenges.list(), []);
  const title = (id: string) => challenges.data?.find((c) => c.id === id)?.title ?? id;
  const selected = list.data?.find((s) => s.id === submissionId) ?? null;

  return (
    <div className="mx-auto grid max-w-5xl gap-4 p-4 md:grid-cols-[18rem_1fr]">
      <section aria-label="Submission history">
        <h2 className="mb-2 text-base font-semibold">Submissions</h2>
        {list.loading && <p className="text-sm text-dim">Loading…</p>}
        {list.error && <p role="alert" className="text-sm text-bad">{list.error}</p>}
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
        {submissionId && list.data && !selected && <p role="alert" className="text-sm text-bad">That submission was not found.</p>}
        {selected && <Detail submission={selected} title={title(selected.challengeId)} />}
      </section>
    </div>
  );
}

function Detail({ submission, title }: { submission: Submission; title: string }) {
  return (
    <div className="space-y-3">
      {submission.source === 'mock' && (
        <p role="note" className="rounded border border-warn/30 bg-warn/10 px-3 py-1.5 text-xs text-warn">
          Sample data. This build is not connected to the judge, so this submission was not evaluated.
        </p>
      )}
      <div className="flex items-baseline gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <span className="font-mono text-lg">{submission.score ?? '—'} <span className="text-sm text-dim">/ {submission.maxScore}</span></span>
        <span className="text-sm text-dim">{submission.passedTests}/{submission.totalTests} tests passed</span>
      </div>
      <ul className="divide-y divide-line rounded border border-line text-sm">
        {submission.results.map((t) => (
          <li key={t.testId} className="px-3 py-2">
            <details>
              <summary className="flex cursor-pointer items-center gap-3">
                <span className={`w-14 font-semibold ${TEST_TONE[t.status]}`}>{t.status}</span>
                <span>{t.name}</span>
                {!t.isPublic && <span className="chip">hidden</span>}
                <span className="ml-auto font-mono text-xs text-faint">{t.durationMs} ms</span>
              </summary>
              {t.isPublic ? (
                <div className="mt-2 grid gap-2 font-mono text-xs sm:grid-cols-3">
                  <Cell label="Input" value={t.input} />
                  <Cell label="Expected" value={t.expectedOutput} />
                  <Cell label="Actual" value={t.actualOutput} />
                </div>
              ) : (
                <p className="mt-2 text-xs text-dim">Details of hidden tests are not shown.</p>
              )}
              {t.message && <p className="mt-1 text-xs text-warn">{t.message}</p>}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Cell({ label, value }: { label: string; value?: string }) {
  return (
    <div className="min-w-0">
      <div className="mb-0.5 font-sans text-xs text-dim">{label}</div>
      <pre className="overflow-auto whitespace-pre-wrap rounded-sm bg-panel p-1.5">{value ?? '(none)'}</pre>
    </div>
  );
}
