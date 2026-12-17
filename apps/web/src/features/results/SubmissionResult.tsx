import { Link } from 'react-router-dom';
import type { Submission, TestResult } from '@arena/shared';

const TEST_TONE: Record<TestResult['status'], string> = {
  passed: 'text-ok', failed: 'text-bad', error: 'text-bad', timeout: 'text-warn',
};
const TEST_LABEL: Record<TestResult['status'], string> = {
  passed: 'Passed', failed: 'Failed', error: 'Error', timeout: 'Time limit exceeded',
};
const STATUS_LABEL: Record<Submission['status'], string> = {
  queued: 'Queued for judging', judging: 'Judging public and hidden tests…', judged: 'Judging complete', failed: 'Judging failed',
};

export function SubmissionResult({ submission, title, embedded = false }: { submission: Submission; title: string; embedded?: boolean }) {
  const pending = submission.status === 'queued' || submission.status === 'judging';
  const judged = submission.status === 'judged';
  const publicTests = submission.results.filter(test => test.isPublic);
  const hiddenTests = submission.results.filter(test => !test.isPublic);
  return (
    <div className="space-y-3">
      {submission.source === 'mock' && (
        <p role="note" className="rounded border border-warn/30 bg-warn/10 px-3 py-1.5 text-xs text-warn">
          Sample data. This build is not connected to the judge, so this submission was not evaluated.
        </p>
      )}
      {!embedded && <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="text-xs text-dim">Official submission result</p>
          <h2 className="text-base font-semibold">{title}</h2>
        </div>
        <Link className="btn" to={`/challenges/${submission.challengeId}`}>Back to challenge</Link>
      </div>}
      <div className={`rounded border border-line bg-panel ${embedded ? 'p-2' : 'p-3'}`}>
        <div className={embedded ? 'flex flex-wrap items-baseline justify-between gap-2' : ''}>
          <p role="status" aria-live="polite" className="text-sm">{STATUS_LABEL[submission.status]}</p>
          <p aria-label="Submission score" className={`font-mono ${embedded ? 'text-base' : 'mt-1 text-lg'}`}>
            Score: {pending ? 'calculating…' : judged ? `${submission.score ?? '—'} / ${submission.maxScore}` : 'unavailable'}
          </p>
        </div>
        {judged && submission.totalTests > 0 && <p className={`${embedded ? 'text-xs' : 'text-sm'} text-dim`}>{submission.passedTests}/{submission.totalTests} tests passed</p>}
        {pending && <p className="mt-1 text-sm text-dim">Results and points will appear automatically when judging finishes.</p>}
        {judged && !embedded && <p className="mt-1 text-xs text-dim">Points reflect weighted test results. Your best judged score counts on the leaderboard.</p>}
      </div>
      {submission.message && <p role="alert" className="text-sm text-bad">{submission.message}</p>}
      {submission.compileOutput && <pre className="overflow-auto whitespace-pre-wrap rounded border border-line p-2 font-mono text-xs">{submission.compileOutput}</pre>}
      {judged && <>
        {!embedded && <TestGroup tests={publicTests} isPublic />}
        <TestGroup tests={hiddenTests} isPublic={false} compact={embedded} />
        {embedded && <details>
          <summary className="cursor-pointer text-sm font-semibold">Public tests: {publicTests.filter(test => test.status === 'passed').length}/{publicTests.length} passed</summary>
          <div className="mt-2"><TestGroup tests={publicTests} isPublic /></div>
        </details>}
      </>}
    </div>
  );
}

function TestGroup({ tests, isPublic, compact = false }: { tests: TestResult[]; isPublic: boolean; compact?: boolean }) {
  const label = isPublic ? 'Public tests' : 'Hidden tests';
  const passed = tests.filter(test => test.status === 'passed').length;
  return (
    <section aria-label={isPublic ? 'Public test results' : 'Hidden test results'} className={compact ? 'space-y-1' : 'space-y-2'}>
      <h3 className={`${compact ? 'text-xs' : 'text-sm'} font-semibold`}>{label}: {passed}/{tests.length} passed</h3>
      {tests.length > passed && <p className="text-xs text-warn">{tests.length - passed} did not pass. See each test status below.</p>}
      {tests.length === 0 && <p className="text-xs text-dim">No {label.toLowerCase()} were reported for this submission.</p>}
      {!isPublic && tests.length > 0 && <p className="text-xs text-dim">{compact ? 'Hidden inputs and outputs stay private.' : 'Hidden inputs and expected outputs are private. Each test’s status is shown below.'}</p>}
      <ul className={compact ? 'grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-3' : 'divide-y divide-line rounded border border-line text-sm'}>
        {tests.map((test, index) => (
          <li key={test.testId} className={compact ? 'rounded border border-line p-1.5' : 'px-3 py-2'}>
            {isPublic ? (
              <details>
                <summary className="flex cursor-pointer items-center gap-3">
                  <span className={`font-semibold ${TEST_TONE[test.status]}`}>{TEST_LABEL[test.status]}</span>
                  <span>{test.name}</span>
                  <span className="ml-auto font-mono text-xs text-faint">{test.durationMs} ms</span>
                </summary>
                <div className="mt-2 grid gap-2 font-mono text-xs sm:grid-cols-3">
                  <Cell label="Input" value={test.input} />
                  <Cell label="Expected" value={test.expectedOutput} />
                  <Cell label="Actual" value={test.actualOutput} />
                </div>
                {test.message && <p className="mt-1 text-xs text-warn">{test.message}</p>}
              </details>
            ) : compact ? (
              <div>
                <div className="flex justify-between gap-1"><span>Hidden test {index + 1}</span><span className="font-mono text-faint">{test.durationMs} ms</span></div>
                <span className={`font-semibold ${TEST_TONE[test.status]}`}>{TEST_LABEL[test.status]}</span>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span className={`font-semibold ${TEST_TONE[test.status]}`}>{TEST_LABEL[test.status]}</span>
                <span>Hidden test {index + 1}</span>
                <span className="ml-auto font-mono text-xs text-faint">{test.durationMs} ms</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cell({ label, value }: { label: string; value?: string }) {
  return <div className="min-w-0">
    <div className="mb-0.5 font-sans text-xs text-dim">{label}</div>
    <pre className="overflow-auto whitespace-pre-wrap rounded-sm bg-panel p-1.5">{value ?? '(none)'}</pre>
  </div>;
}
