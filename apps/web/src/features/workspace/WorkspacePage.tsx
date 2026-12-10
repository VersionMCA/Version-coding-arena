import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from 'zustand';
import type { Challenge, EventSession } from '@arena/shared';
import { ConfirmAction } from '../../components/ConfirmAction';
import { DifficultyChip } from '../../components/DifficultyChip';
import { IconLogo, IconPlay } from '../../components/icons';
import { EditorOutput, EditorProvider, EditorWorkspace, FileExplorer, useEditorStoreApi } from '../../editor';
import { useEditorContext } from '../../editor/EditorProvider';
import { formatDuration } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { useCountdown } from '../../lib/useCountdown';
import { useServices } from '../../services/ServicesContext';
import { useSession } from '../auth/AuthProvider';
import { AIPanel } from '../ai/AIPanel';
import { createAIStore } from '../ai/aiStore';
import { ProblemPanel } from './ProblemPanel';
import { createRunStore } from './runStore';
import { submitSolution } from './submit';

type MobileTab = 'problem' | 'editor' | 'ai';

export function WorkspacePage() {
  const { challengeId = '' } = useParams();
  const services = useServices();
  const session = useSession();
  const challenge = useAsync(() => services.challenges.get(challengeId), [challengeId]);
  const event = useAsync(() => services.event.getSession(), []);

  if (challenge.loading || event.loading) {
    return <Centered>Loading challenge…</Centered>;
  }
  if (challenge.error || !challenge.data) {
    return (
      <Centered>
        <p className="text-bad" role="alert">{challenge.error ?? 'Challenge not found.'}</p>
        <Link className="btn mt-3" to="/">Back to dashboard</Link>
      </Centered>
    );
  }
  return (
    <EditorProvider key={challenge.data.id} challenge={challenge.data} participantId={session.participant.id}>
      <WorkspaceInner challenge={challenge.data} event={event.data} />
    </EditorProvider>
  );
}

function WorkspaceInner({ challenge, event }: { challenge: Challenge; event: EventSession | null }) {
  const services = useServices();
  const session = useSession();
  const navigate = useNavigate();
  const editorStore = useEditorStoreApi();
  const { commandsRef } = useEditorContext();
  const [mobileTab, setMobileTab] = useState<MobileTab>('editor');
  const [submitError, setSubmitError] = useState<string | null>(null);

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
        editor: {
          activePath: () => editorStore.getState().activePath,
          readFile: (path) => editorStore.getState().collectFiles().find((f) => f.path === path)?.content,
          replaceContent: (path, content) => editorStore.getState().replaceContent(path, content),
        },
      }),
    [services.ai, challenge.id, editorStore],
  );
  const usage = useStore(aiStore, (s) => s.usage);

  useEffect(() => {
    commandsRef.current.onRun = () => void runStore.getState().run('sample');
  }, [commandsRef, runStore]);

  const remaining = useCountdown(event?.endsAt, event?.serverTime);

  const submit = async () => {
    setSubmitError(null);
    const outcome = await submitSolution(services.submissions, challenge.id, editorStore.getState().collectFiles());
    if (outcome.ok) navigate(`/submissions/${outcome.submissionId}`);
    else setSubmitError(outcome.message);
  };

  const panel = (tab: MobileTab) => (mobileTab === tab ? 'flex' : 'hidden') + ' lg:flex';

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
        <Link to="/" aria-label="Back to dashboard" title="Back to dashboard"><IconLogo /></Link>
        <h1 className="truncate text-sm font-semibold">{challenge.title}</h1>
        <DifficultyChip difficulty={challenge.difficulty} />
        <span className="chip hidden sm:inline-flex">{challenge.maxScore} pts</span>
        <div className="ml-auto flex items-center gap-4 text-sm">
          <span title="Time remaining" className="font-mono tabular-nums" aria-label="Time remaining">
            {remaining === null ? '--:--' : formatDuration(remaining)}
          </span>
          <span className="hidden text-dim sm:inline" title="AI requests used">
            AI {usage ? `${usage.remaining}/${usage.budget} left` : '—'}
          </span>
          <span className="hidden text-dim md:inline">{session.participant.displayName}</span>
        </div>
      </header>

      <nav className="flex shrink-0 border-b border-line bg-panel lg:hidden" aria-label="Workspace sections">
        {(['problem', 'editor', 'ai'] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={`flex-1 py-1.5 text-sm ${mobileTab === t ? 'bg-raised text-ink' : 'text-dim'}`}
            aria-pressed={mobileTab === t}
            onClick={() => setMobileTab(t)}
          >
            {t === 'problem' ? 'Problem' : t === 'editor' ? 'Editor' : 'AI'}
          </button>
        ))}
      </nav>

      <div className="flex min-h-0 flex-1">
        <aside className={`${panel('problem')} w-full min-w-0 flex-col border-r border-line bg-panel lg:w-[22rem] lg:shrink-0`}>
          <ProblemPanel challenge={challenge} />
          <div className="flex max-h-[45%] min-h-[7rem] shrink-0 flex-col border-t border-line">
            <FileExplorer />
          </div>
        </aside>

        <div className={`${panel('editor')} min-w-0 flex-1 flex-col`}>
          <EditorWorkspace
            toolbarTrailing={
              <>
                <button type="button" className="btn" disabled={running} onClick={() => void runStore.getState().run('compile')} title="Compile or syntax-check without tests">
                  Compile
                </button>
                <button type="button" className="btn btn-primary" disabled={running} onClick={() => void runStore.getState().run('sample')} title="Run sample tests (Ctrl+Enter)">
                  <IconPlay width={11} height={11} /> {running ? 'Running…' : 'Run samples'}
                </button>
                <ConfirmAction
                  label="Submit"
                  confirmLabel="Submit solution"
                  className="btn"
                  title="Submit for hidden-test evaluation"
                  onConfirm={() => void submit()}
                />
              </>
            }
          />
          {submitError && (
            <div role="alert" className="flex shrink-0 items-center gap-2 border-t border-bad/40 bg-bad/10 px-3 py-1 text-xs text-bad">
              {submitError}
              <button type="button" className="ml-auto text-dim hover:text-ink" onClick={() => setSubmitError(null)}>Dismiss</button>
            </div>
          )}
          <div className="h-56 shrink-0">
            <EditorOutput state={output} />
          </div>
        </div>

        <aside className={`${panel('ai')} w-full min-w-0 flex-col border-l border-line lg:w-80 lg:shrink-0`}>
          <AIPanel store={aiStore} />
        </aside>
      </div>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center text-sm text-dim">{children}</div>;
}
