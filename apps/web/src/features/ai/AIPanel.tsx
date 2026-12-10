import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { MAX_AI_PROMPT_CHARS, type AIMessage, type AIPatch } from '@arena/shared';
import { IconSpark } from '../../components/icons';
import type { AIStore } from './aiStore';

export function AIPanel({ store }: { store: StoreApi<AIStore> }) {
  const messages = useStore(store, (s) => s.messages);
  const usage = useStore(store, (s) => s.usage);
  const sending = useStore(store, (s) => s.sending);
  const [prompt, setPrompt] = useState('');
  const [includeFile, setIncludeFile] = useState(true);
  const [wantsPatch, setWantsPatch] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void store.getState().refreshUsage();
  }, [store]);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, sending]);

  const exhausted = usage !== null && usage.remaining <= 0;
  const submit = () => {
    if (!prompt.trim() || sending || exhausted) return;
    void store.getState().send({ prompt, includeActiveFile: includeFile, wantsPatch });
    setPrompt('');
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };
  const pct = usage ? Math.min(100, Math.round((usage.used / Math.max(1, usage.budget)) * 100)) : 0;

  return (
    <section aria-label="AI assistant" className="flex h-full min-h-0 flex-col bg-panel">
      <div className="panel-title justify-between">
        <span className="flex items-center gap-1.5"><IconSpark width={12} height={12} /> AI assistant</span>
        <span className="font-mono text-xs" aria-label="AI usage">
          {usage ? `${usage.used}/${usage.budget} used` : 'usage unavailable'}
        </span>
      </div>
      <div className="h-0.5 shrink-0 bg-line" role="presentation">
        <div className={`h-full ${pct > 85 ? 'bg-bad' : pct > 60 ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-sm" role="log" aria-live="polite" aria-label="Conversation">
        {messages.length === 0 && (
          <p className="text-dim">
            Ask for an explanation, a bug hunt or a suggested change. Each request uses one of your AI requests, and the
            assistant sees only the files you choose to share.
          </p>
        )}
        {messages.map((m) => (
          <Message key={m.id} message={m} store={store} />
        ))}
        {sending && <p className="text-dim">Waiting for the assistant…</p>}
        <div ref={endRef} />
      </div>

      <form
        className="shrink-0 space-y-2 border-t border-line p-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          className="input min-h-[64px] resize-y"
          aria-label="Message to the AI assistant"
          placeholder={exhausted ? 'Your AI budget is used up.' : 'Ask about your code…'}
          value={prompt}
          maxLength={MAX_AI_PROMPT_CHARS}
          disabled={exhausted}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={onKey}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-dim">
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={includeFile} onChange={(e) => setIncludeFile(e.target.checked)} /> Share active file
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={wantsPatch} onChange={(e) => setWantsPatch(e.target.checked)} /> Ask for a patch
          </label>
          <button type="submit" className="btn btn-primary ml-auto" disabled={!prompt.trim() || sending || exhausted}>
            Send
          </button>
        </div>
      </form>
    </section>
  );
}

function Message({ message, store }: { message: AIMessage; store: StoreApi<AIStore> }) {
  const isUser = message.role === 'user';
  return (
    <div className={isUser ? 'ml-6' : 'mr-2'}>
      <div className="mb-0.5 text-xs text-faint">{isUser ? 'You' : 'Assistant'}</div>
      {message.error ? (
        <p role="alert" className="rounded border border-bad/40 bg-bad/10 px-2.5 py-1.5 text-bad">{message.error}</p>
      ) : (
        <p className={`whitespace-pre-wrap rounded px-2.5 py-1.5 ${isUser ? 'bg-accent/15' : 'bg-raised'}`}>{message.content}</p>
      )}
      {message.patches?.map((patch) => <PatchCard key={patch.id} patch={patch} store={store} />)}
    </div>
  );
}

export function PatchCard({ patch, store }: { patch: AIPatch; store: StoreApi<AIStore> }) {
  const applied = useStore(store, (s) => s.applied[patch.id]);
  const error = useStore(store, (s) => s.patchErrors[patch.id]);
  return (
    <div className="mt-2 rounded border border-line bg-bg" data-testid="patch-card">
      <div className="flex items-center gap-2 border-b border-line px-2 py-1">
        <span className="font-mono text-xs">{patch.path}</span>
        <span className="text-xs text-dim">suggested patch</span>
      </div>
      <p className="px-2 pt-1.5 text-xs text-dim">{patch.description}</p>
      <div className="space-y-1.5 p-2">
        {patch.edits.map((edit, i) => (
          <div key={i}>
            <div className="text-xs text-faint">
              {edit.startLine === edit.endLine + 1
                ? `Insert before line ${edit.startLine}`
                : `Replace lines ${edit.startLine}-${edit.endLine}`}
            </div>
            <pre className="overflow-auto rounded-sm bg-panel p-1.5 font-mono text-xs text-ok">{edit.replacement || '(delete these lines)'}</pre>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="px-2 pb-1 text-xs text-bad">{error}</p>}
      <div className="flex gap-2 border-t border-line p-2">
        {applied ? (
          <button type="button" className="btn" onClick={() => store.getState().undoPatch(patch.id)}>Undo patch</button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => store.getState().applyPatchById(patch)}>Apply patch</button>
        )}
        <span className="self-center text-xs text-faint">Review before applying. The result is not tested for you.</span>
      </div>
    </div>
  );
}
