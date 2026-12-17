import { useState } from 'react';
import type { ExecutionResult, TestResult } from '@arena/shared';

export type OutputState =
  | { status: 'idle' }
  | { status: 'running'; mode: 'compile' | 'sample' }
  | { status: 'error'; message: string }
  | { status: 'done'; result: ExecutionResult };

type Tab = 'tests' | 'compile' | 'output';

const STATUS_STYLE: Record<TestResult['status'], string> = {
  passed: 'text-ok',
  failed: 'text-bad',
  error: 'text-bad',
  timeout: 'text-warn',
};

export function EditorOutput({ state }: { state: OutputState }) {
  const [tab, setTab] = useState<Tab>('tests');
  const result = state.status === 'done' ? state.result : null;
  const passed = result?.tests.filter((t) => t.status === 'passed').length ?? 0;

  return (
    <section aria-label="Output" className="flex h-full min-h-0 flex-col border-t border-line bg-panel">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-line px-2" role="tablist">
        {(['tests', 'compile', 'output'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            className={`rounded px-2 py-0.5 text-xs ${tab === t ? 'bg-raised text-ink' : 'text-dim hover:text-ink'}`}
            onClick={() => setTab(t)}
          >
            {t === 'tests' ? 'Sample tests' : t === 'compile' ? 'Compilation' : 'Program output'}
          </button>
        ))}
        {result && result.tests.length > 0 && (
          <span className={`ml-auto text-xs ${passed === result.tests.length ? 'text-ok' : 'text-warn'}`}>
            {passed}/{result.tests.length} passed
          </span>
        )}
      </div>

      {result?.source === 'mock' && (
        <p className="shrink-0 border-b border-warn/30 bg-warn/10 px-3 py-1 text-xs text-warn" role="note">
          Mock result. The judge is not connected, so your code was not run and this is not an evaluation.
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs" aria-live="polite">
        {state.status === 'idle' && (
          <p className="font-sans text-sm text-dim">
            No sample results yet.
          </p>
        )}
        {state.status === 'running' && <p className="font-sans text-sm text-dim">Running…</p>}
        {state.status === 'error' && <p className="font-sans text-sm text-bad">{state.message}</p>}
        {result && result.status !== 'completed' && (
          <div role="alert" className="mb-2 text-bad">
            <p>{result.status === 'unavailable' ? 'Execution was interrupted. Run the samples again.' : result.status === 'compile_error' ? 'Compilation failed.' :
              result.status === 'timeout' ? 'Execution time limit exceeded.' : 'The program could not finish successfully.'}</p>
            {result.compileOutput && <pre className="mt-2 whitespace-pre-wrap">{result.compileOutput}</pre>}
          </div>
        )}
        {result && tab === 'tests' && <TestList tests={result.tests} mode={result.mode} />}
        {result && tab === 'compile' && (
          <pre className="whitespace-pre-wrap text-dim">{result.compileOutput || 'No compiler output.'}</pre>
        )}
        {result && tab === 'output' && (
          <div className="space-y-2">
            <pre className="whitespace-pre-wrap text-ink">{result.stdout || '(no stdout)'}</pre>
            {result.stderr && <pre className="whitespace-pre-wrap text-bad">{result.stderr}</pre>}
          </div>
        )}
      </div>
    </section>
  );
}

function TestList({ tests, mode }: { tests: TestResult[]; mode: 'compile' | 'sample' }) {
  if (tests.length === 0) {
    return (
      <p className="font-sans text-sm text-dim">
        {mode === 'compile' ? 'Compile-only run: no tests were executed.' : 'This run reported no tests.'}
      </p>
    );
  }
  return (
    <ul className="space-y-1.5">
      {tests.map((t) => (
        <li key={t.testId} className="rounded border border-line bg-bg">
          <details open={t.status !== 'passed'}>
            <summary className="flex cursor-pointer items-center gap-2 px-2 py-1.5">
              <span className={`w-14 font-semibold ${STATUS_STYLE[t.status]}`}>{t.status}</span>
              <span className="font-sans text-sm text-ink">{t.name}</span>
              <span className="ml-auto text-faint">{t.durationMs} ms</span>
            </summary>
            <div className="space-y-2 border-t border-line px-2 py-2">
              {t.input !== undefined && <Block label="Input" value={t.input} />}
              {t.expectedOutput !== undefined && <Block label="Expected" value={t.expectedOutput} />}
              {t.actualOutput !== undefined && <Block label="Actual" value={t.actualOutput} />}
              {t.message && <p className="font-sans text-xs text-warn">{t.message}</p>}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

function Block({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="mb-0.5 font-sans text-xs text-dim">{label}</div>
      <pre className="overflow-auto whitespace-pre-wrap rounded-sm bg-panel p-1.5 text-ink">{value || '(empty)'}</pre>
    </div>
  );
}
