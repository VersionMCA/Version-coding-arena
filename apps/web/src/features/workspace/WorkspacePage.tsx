import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useStore } from 'zustand';
import type { Challenge, EventSession } from '@arena/shared';
import { DifficultyChip } from '../../components/DifficultyChip';
import { IconChevron, IconPlay } from '../../components/icons';
import { ResizeHandle } from '../../components/ResizeHandle';
import { DEFAULT_LAYOUT, fitSidePanels, EditorOutput, EditorProvider, EditorWorkspace, useEditorStoreApi } from '../../editor';
import { useEditorContext } from '../../editor/EditorProvider';
import { formatDuration } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { useCountdown } from '../../lib/useCountdown';
import { useElementSize } from '../../lib/useElementSize';
import { useCompetitionSession } from '../../lib/useCompetitionSession';
import { useServices } from '../../services/ServicesContext';
import { useSession } from '../auth/AuthProvider';
import { AIPanel } from '../ai/AIPanel';
import { createAIStore } from '../ai/aiStore';
import { ProblemPanel } from './ProblemPanel';
import { createRunStore } from './runStore';
import { createSubmissionStore, isJudging } from './submissionStore';
import { SubmissionPanel } from './SubmissionPanel';
import { WorkspaceLayoutMenu } from './WorkspaceLayoutMenu';

type MobileTab = 'problem' | 'editor' | 'ai';

export function WorkspacePage() {
  const { challengeId = '' } = useParams();
  const services = useServices();
  const session = useSession();
  const challenge = useAsync(() => services.challenges.get(challengeId), [challengeId]);
  const event = useCompetitionSession();

  if (challenge.loading || event.loading) {
    return <Centered>Loading challenge…</Centered>;
  }
  if (challenge.error || (event.error && !event.data) || !challenge.data || !event.data) {
    return (
      <Centered>
        <p className="text-bad" role="alert">{challenge.error ?? event.error ?? 'Challenge not found.'}</p>
        <button className="btn mt-3" onClick={() => { challenge.reload(); event.reload(); }}>Retry</button>
        <Link className="btn mt-3" to="/">Back to dashboard</Link>
      </Centered>
    );
  }
  return (
    <EditorProvider key={JSON.stringify([session.participant.id, event.data.id, challenge.data.id])} eventId={event.data.id} challenge={challenge.data} participantId={session.participant.id}>
      <WorkspaceInner challenge={challenge.data} event={event.data} />
    </EditorProvider>
  );
}

function WorkspaceInner({ challenge, event }: { challenge: Challenge; event: EventSession }) {
  const services = useServices();
  const session = useSession();
  const editorStore = useEditorStoreApi();
  const { commandsRef, layoutStore } = useEditorContext();
  const layout = useStore(layoutStore);
  const [contentRef, content] = useElementSize();
  const [frameRef, frame] = useElementSize();
  const sides = fitSidePanels(layout, content.width);
  const maxProblem = Math.max(200, Math.min(520, (content.width || 1440) - 24 - 12 - (layout.showAI ? sides.ai + 12 : 0) - 480));
  const maxAI = Math.max(220, Math.min(480, (content.width || 1440) - 24 - 12 - (layout.showProblem ? sides.problem + 12 : 0) - 480));
  const maxResults = Math.max(100, Math.min(600, (frame.height || 800) * 0.6, (frame.height || 800) - (frame.width < 640 ? 430 : 300)));
  const resultsHeight = Math.min(layout.resultsHeight, maxResults);
  const [mobileTab, setMobileTab] = useState<MobileTab>('editor');
  const [resultsTab, setResultsTab] = useState<'sample' | 'submission'>('sample');
  useEffect(() => {
    if ((mobileTab === 'problem' && !layout.showProblem) || (mobileTab === 'ai' && !layout.showAI)) setMobileTab('editor');
  }, [mobileTab, layout.showProblem, layout.showAI]);
  const submissionStore = useMemo(() => createSubmissionStore({
    submissions: services.submissions, participantId: session.participant.id, eventId: event.id, challengeId: challenge.id,
    collectFiles: () => editorStore.getState().collectFiles(),
  }), [services.submissions, session.participant.id, event.id, challenge.id, editorStore]);
  const submissionState = useStore(submissionStore);
  const submitting = submissionState.submitting;
  const judging = isJudging(submissionState.submission);
  const busy = submitting || judging;
  useEffect(() => {
    void submissionStore.getState().load();
    const reconnect = () => void submissionStore.getState().refresh();
    window.addEventListener('online', reconnect);
    return () => { window.removeEventListener('online', reconnect); submissionStore.getState().dispose(); };
  }, [submissionStore]);
  useEffect(() => {
    if (submitting || submissionState.submission?.id) setResultsTab('submission');
  }, [submitting, submissionState.submission?.id]);
  const editorReady = useStore(editorStore, s => s.status === 'ready');
  const remaining = useCountdown(event.timingMode === 'participant' ? event.timer?.endsAt : event.endsAt, event.serverTime);
  const timeAvailable = event.status === 'live' && remaining !== null && remaining > 0;

  const runStore = useMemo(
    () =>
      createRunStore({
        execution: services.execution,
        challengeId: challenge.id,
        collectFiles: () => editorStore.getState().collectFiles(),
      }),
    [services.execution, challenge.id, editorStore],
  );
  const output = useStore(runStore, (s) => s.output);
  const running = output.status === 'running';

  const aiStore = useMemo(
    () =>
      createAIStore({
        ai: services.ai,
        challengeId: challenge.id,
        participantId: session.participant.id,
        eventId: event.id,
        editor: {
          activePath: () => editorStore.getState().activePath,
          collectFiles: () => editorStore.getState().collectFiles(),
          latestExecutionId: () => { const output = runStore.getState().output; return output.status === 'done' && output.result.source === 'live' ? output.result.id : undefined; },
        },
      }),
    [services.ai, challenge.id, editorStore, runStore, session.participant.id, event.id],
  );
  const usage = useStore(aiStore, (s) => s.usage);

  useEffect(() => {
    commandsRef.current.onRun = () => {
      if (!busy && editorReady && timeAvailable) {
        layoutStore.getState().show('showResults', true); setMobileTab('editor');
        setResultsTab('sample'); void runStore.getState().run('sample');
      }
    };
  }, [commandsRef, runStore, busy, editorReady, layoutStore, timeAvailable]);

  const submit = () => {
    if (running || !editorReady || !timeAvailable) return;
    layout.show('showResults', true);
    setResultsTab('submission');
    void submissionStore.getState().submit();
  };

  const panel = (tab: MobileTab) => {
    if ((tab === 'problem' && !layout.showProblem) || (tab === 'ai' && !layout.showAI)) return 'hidden';
    return (mobileTab === tab ? 'flex' : 'hidden') + ' xl:flex';
  };
  const run = (mode: 'compile' | 'sample') => {
    if (!timeAvailable) return;
    layout.show('showResults', true); setResultsTab('sample'); void runStore.getState().run(mode);
  };

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel px-3 sm:gap-3 sm:px-4">
        <Link className="btn btn-ghost shrink-0 !gap-1 !px-2 !text-xs" to="/" aria-label="Back to dashboard" title="Back to dashboard">
          <IconChevron className="rotate-180" /><span className="hidden sm:inline">Back to dashboard</span><span className="sm:hidden">Dashboard</span>
        </Link>
        <h1 className="min-w-0 truncate text-sm font-semibold sm:text-base">{challenge.title}</h1>
        <DifficultyChip difficulty={challenge.difficulty} />
        <span className="chip hidden sm:inline-flex">{challenge.maxScore} pts</span>
        <div className="ml-auto flex shrink-0 items-center gap-2 text-sm sm:gap-4">
          <WorkspaceLayoutMenu store={layoutStore} />
          <span title="Time remaining" className="rounded-md border border-line bg-bg px-2.5 py-1 font-mono font-semibold tabular-nums text-accent" aria-label="Time remaining">
            {remaining === null ? '--:--' : formatDuration(remaining)}
          </span>
          <span className="hidden text-dim sm:inline" title="AI requests used">
            AI {usage ? `${usage.remaining}/${usage.budget} left` : '—'}
          </span>
          <span className="hidden text-dim md:inline">{session.participant.displayName}</span>
        </div>
      </header>

      <nav className="flex shrink-0 border-b border-line bg-panel xl:hidden" aria-label="Workspace sections">
        {(['problem', 'editor', 'ai'] as const).filter(t => t === 'editor' || (t === 'problem' ? layout.showProblem : layout.showAI)).map((t) => (
          <button
            key={t}
            type="button"
            className={`flex-1 border-b-2 py-2 text-sm font-medium ${mobileTab === t ? 'border-accent bg-accent/10 text-accent' : 'border-transparent text-dim'}`}
            aria-pressed={mobileTab === t}
            onClick={() => setMobileTab(t)}
          >
            {t === 'problem' ? 'Problem' : t === 'editor' ? 'Editor' : 'AI'}
          </button>
        ))}
      </nav>

      <div ref={contentRef} className="flex min-h-0 flex-1 p-3" style={{ '--problem-width': `${sides.problem}px`, '--ai-width': `${sides.ai}px` } as CSSProperties}>
        <aside id="workspace-problem" className={`${panel('problem')} w-full min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel xl:w-[var(--problem-width)] xl:shrink-0`}>
          <div className="panel-title !h-11 text-ink">Problem statement</div>
          <ProblemPanel challenge={challenge} />
        </aside>
        {layout.showProblem && <ResizeHandle label="Resize problem panel" controls="workspace-problem" axis="x" value={sides.problem} min={200} max={maxProblem}
          className="!hidden xl:!flex" onChange={value => layout.resize('problemWidth', value)} onCommit={layout.commit}
          onReset={() => { layout.resize('problemWidth', DEFAULT_LAYOUT.problemWidth); layout.commit(); }} />}

        <div ref={frameRef} className={`${panel('editor')} min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-lg shadow-black/10`}>
          <EditorWorkspace
            toolbarMenu={<button type="button" className="btn btn-ghost w-full justify-start" disabled={running || busy || !editorReady || !timeAvailable}
              onClick={() => run('compile')} title="Compile or syntax-check without tests">Compile</button>}
            toolbarTrailing={
              <>
                <button type="button" aria-label="Run samples" className="btn !gap-1 border-accent/40 bg-accent/10 !px-2 !py-1 !text-xs text-accent hover:bg-accent/20" disabled={running || busy || !editorReady || !timeAvailable} onClick={() => run('sample')} title={timeAvailable ? 'Run sample tests (Ctrl+Enter)' : 'Your arena time is not active'}>
                  <IconPlay width={11} height={11} /> {running ? 'Running…' : 'Run'}
                </button>
                <button type="button" className="btn btn-primary !px-2.5 !py-1 !text-xs" disabled={running || busy || submissionState.loading || !editorReady || !timeAvailable}
                  title="Run public and hidden tests and view your score" onClick={submit}>
                  {submitting ? 'Submitting…' : judging ? 'Judging…' : 'Submit'}
                </button>
              </>
            }
          />
          {layout.showResults && <ResizeHandle label="Resize results panel" controls="workspace-results" axis="y" direction={-1} value={resultsHeight} min={100} max={maxResults}
            onChange={value => layout.resize('resultsHeight', value)} onCommit={layout.commit}
            onReset={() => { layout.resize('resultsHeight', DEFAULT_LAYOUT.resultsHeight); layout.commit(); }} />}
          {!layout.showResults && <button type="button" className="btn btn-ghost shrink-0 rounded-none border-t border-line !py-1 text-xs" onClick={() => layout.show('showResults', true)}>Show results panel</button>}
          <section id="workspace-results" aria-label="Workspace results" style={{ height: resultsHeight }} className={`${layout.showResults ? 'flex' : 'hidden'} shrink-0 flex-col border-t border-line`}>
            <div className="flex shrink-0 items-center justify-between gap-1 border-b border-line bg-panel px-3 py-1.5">
              <div role="tablist" aria-label="Result type" className="flex gap-1">
              {(['sample', 'submission'] as const).map(tab => <button key={tab} type="button" role="tab"
                aria-selected={resultsTab === tab} onClick={() => setResultsTab(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${resultsTab === tab ? 'bg-accent/10 text-accent' : 'text-dim hover:text-ink'}`}>
                {tab === 'sample' ? 'Sample runs' : 'Submission results'}
              </button>)}
              </div>
              <button type="button" aria-label="Hide results panel" className="btn btn-ghost !px-2 !py-1 !text-xs" onClick={() => layout.show('showResults', false)}>Hide</button>
            </div>
            {resultsTab === 'sample' ? <EditorOutput state={output} /> :
              <SubmissionPanel state={submissionState} title={challenge.title} />}
          </section>
        </div>

        {layout.showAI && <ResizeHandle label="Resize AI panel" controls="workspace-ai" axis="x" direction={-1} value={sides.ai} min={220} max={maxAI}
          className="!hidden xl:!flex" onChange={value => layout.resize('aiWidth', value)} onCommit={layout.commit}
          onReset={() => { layout.resize('aiWidth', DEFAULT_LAYOUT.aiWidth); layout.commit(); }} />}
        <aside id="workspace-ai" className={`${panel('ai')} w-full min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel xl:w-[var(--ai-width)] xl:shrink-0`}>
          <AIPanel store={aiStore} />
        </aside>
      </div>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center text-sm text-dim">{children}</div>;
}
