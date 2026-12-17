import type { SubmissionStore } from './submissionStore';
import { SubmissionResult } from '../results/SubmissionResult';

export function SubmissionPanel({ state, title }: { state: SubmissionStore; title: string }) {
  return <div className="min-h-0 flex-1 overflow-auto bg-panel p-3">
    {state.error && <div role="alert" className="mb-2 flex items-center gap-2 text-xs text-bad">
      <span>{state.error}</span>
      <button type="button" className="underline" onClick={() => void state.refresh()}>Retry status</button>
      <button type="button" className="ml-auto text-dim" onClick={state.clearError}>Dismiss</button>
    </div>}
    {state.submitting ? <p role="status" className="text-sm text-dim">Sending submission…</p> : state.loading ?
      <p role="status" className="text-sm text-dim">Restoring submission results…</p> : state.submission ? <>
        <SubmissionResult submission={state.submission} title={title} embedded />
        <p className="mt-2 text-xs text-dim">Results apply to your last submitted code. You can keep editing while judging finishes.</p>
      </> : <p className="text-sm text-dim">Submit your solution to see public and hidden test results and your score here.</p>}
  </div>;
}
