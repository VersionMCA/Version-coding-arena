import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { MAX_AI_PROMPT_CHARS, type AIMode, type AIMessage } from '@arena/shared';
import { IconSpark } from '../../components/icons';
import type { AIStore } from './aiStore';
import { MentorMarkdown, safeReference } from './MentorMarkdown';

const MODES: Record<AIMode, { description: string; suggestion: string }> = {
  syntax: { description: 'Language concepts and approved documentation. No problem or code is shared.', suggestion: 'How does a map differ from a set?' },
  explain: { description: 'Understand the public problem and examples. No workspace is shared.', suggestion: 'Explain the input and output format.' },
  debug: { description: 'Inspect current files and the latest available public run.', suggestion: 'Help me narrow down the likely error.' },
  hint: { description: 'One conceptual hint at a time. Sharing code is optional.', suggestion: 'Give me a small hint for the next step.' },
  optimize: { description: 'Discuss efficiency using current code and available public timings.', suggestion: 'What is the time complexity of my approach?' },
  review: { description: 'Review current code against public requirements and edge cases.', suggestion: 'What assumptions should I double-check?' },
};
const PRIMARY_MODES = [
  { mode: 'explain', label: 'Understand' }, { mode: 'hint', label: 'Hint' },
  { mode: 'debug', label: 'Debug' }, { mode: 'syntax', label: 'Language & Docs' },
] as const;
const DEBUG_ACTIONS = [
  { mode: 'debug', label: 'Find bug' }, { mode: 'review', label: 'Edge cases' }, { mode: 'optimize', label: 'Complexity' },
] as const;

export function AIPanel({ store }: { store: StoreApi<AIStore> }) {
  const state = useStore(store);
  const [prompt, setPrompt] = useState('');
  const [shareCode, setShareCode] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const refresh = () => void store.getState().refreshUsage();
    refresh(); void store.getState().load();
    const timer = setInterval(refresh, 15000);
    window.addEventListener('online', refresh); window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); store.getState().dispose(); };
  }, [store]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end' }); }, [state.messages.length, state.sending]);
  const exhausted = !!state.usage && state.usage.remaining <= 0;
  const unavailable = state.usage?.enabled === false;
  const primaryMode = state.mode === 'review' || state.mode === 'optimize' ? 'debug' : state.mode;
  const switchMode = (mode: AIMode) => { setPrompt(''); setShareCode(false); void state.switchMode(mode); };
  const submit = () => {
    if (!prompt.trim() || state.sending || state.loading || exhausted || unavailable) return;
    void state.send({ prompt, shareCode }); setPrompt('');
  };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); }
  };
  return <section aria-label="AI assistant" className="flex h-full min-h-0 flex-col bg-panel">
    <div className="panel-title justify-between">
      <span className="flex items-center gap-1.5"><IconSpark width={12} height={12} /> Agentra</span>
      <span className="font-mono text-xs" aria-label="AI usage">{state.usage ? `${state.usage.remaining}/${state.usage.budget} left` : '…'}</span>
    </div>
    <div className="shrink-0 space-y-1.5 border-b border-line p-2">
      <div className="flex items-center gap-2">
        <select aria-label="AI mode" className="input min-w-0 flex-1 !py-1 text-xs" value={primaryMode} disabled={state.sending || state.loading}
          onChange={event => switchMode(event.target.value as AIMode)}>
          {PRIMARY_MODES.map(({ mode, label }) => <option key={mode} value={mode}>{label}</option>)}
        </select>
        <button className="btn btn-ghost !px-2 !text-xs" disabled={state.loading} onClick={() => void state.clear()}>Clear chat</button>
      </div>
      {primaryMode === 'debug' && <div role="group" aria-label="Debug actions" className="grid grid-cols-3 gap-1">
        {DEBUG_ACTIONS.map(({ mode, label }) => <button key={mode} type="button" aria-pressed={state.mode === mode}
          className={`rounded border px-1 py-1.5 text-[11px] ${state.mode === mode ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line text-dim hover:text-ink'}`}
          disabled={state.sending || state.loading} onClick={() => switchMode(mode)}>{label}</button>)}
      </div>}
      <p className="text-[11px] leading-4 text-dim">{MODES[state.mode].description}</p>
    </div>
    <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-sm" role="log" aria-live="polite" aria-label="Conversation">
      {state.loading && <p role="status" className="text-dim">Restoring conversation…</p>}
      {!state.loading && !state.messages.length && <button className="w-full rounded border border-line p-2 text-left text-xs text-dim hover:text-text"
        onClick={() => setPrompt(MODES[state.mode].suggestion)}>{MODES[state.mode].suggestion}</button>}
      {state.messages.map(message => <Message key={message.id} message={message} mode={state.mode} />)}
      {state.sending && <p role="status" className="text-xs text-dim">{state.phase} Responses are checked before display.</p>}
      {unavailable && <p role="alert" className="text-xs text-warn">{state.usage?.reason}</p>}
      {state.error && <div role="alert" className="rounded border border-bad/40 p-2 text-xs text-bad">{state.error}
        <button className="btn ml-2 !text-xs" disabled={state.sending || state.loading} onClick={() => void state.retry()}>Retry</button></div>}
      <div ref={endRef} />
    </div>
    <form className="shrink-0 space-y-2 border-t border-line p-2" onSubmit={event => { event.preventDefault(); submit(); }}>
      {state.context.length > 0 && <p className="truncate text-[10px] text-faint" title={state.context.join(' · ')}>Last context: {state.context.join(' · ')}</p>}
      {state.mode === 'hint' && <label className="flex items-center gap-1 text-xs text-dim"><input type="checkbox" checked={shareCode}
        onChange={event => setShareCode(event.target.checked)} />Share current workspace</label>}
      <textarea className="input min-h-[64px] resize-y" aria-label="Message to the AI assistant" placeholder={exhausted ? 'Your AI allowance is used up.' : `Ask Agentra…`}
        value={prompt} maxLength={MAX_AI_PROMPT_CHARS} disabled={exhausted || unavailable || state.sending} onChange={event => setPrompt(event.target.value)} onKeyDown={onKey} />
      <div className="flex items-center justify-between text-[10px] text-faint"><span>Mentoring only · no automatic edits</span>
        {state.sending ? <button type="button" className="btn !text-xs" onClick={() => void state.stop()}>Stop generation</button> :
          <button type="submit" className="btn btn-primary !text-xs" disabled={!prompt.trim() || exhausted || unavailable || state.loading}>Send</button>}
      </div>
    </form>
  </section>;
}
function Message({ message, mode }: { message: AIMessage; mode: AIMode }) {
  return <div className={message.role === 'user' ? 'ml-5 rounded bg-accent/10 p-2' : 'rounded bg-raised p-2'}>
    <div className="mb-1 text-[10px] text-faint">{message.role === 'user' ? 'You' : 'Agentra'}</div>
    {message.error ? <p role="alert" className="text-xs text-bad">{message.error}</p> : message.role === 'user' ?
      <p className="whitespace-pre-wrap text-xs">{message.content}</p> : <MentorMarkdown message={message} allowCopy={mode === 'syntax'} />}
    {!!message.context?.length && <p className="mt-2 text-[10px] text-faint">Context: {message.context.join(' · ')}</p>}
    {message.references?.filter(ref => safeReference(ref.url)).map(ref => <a key={ref.url} href={ref.url} target="_blank" rel="noopener noreferrer" className="mt-1 block truncate text-xs text-accent">{ref.title} ↗</a>)}
  </div>;
}
