import { useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { useServices } from '../../services/ServicesContext';
import { createQuestionStore } from './questionStore';
import { QuestionDetails } from './QuestionDetails';
import { QuestionFiles } from './QuestionFiles';
import { QuestionTests } from './QuestionTests';
import { ParticipantTimers } from './ParticipantTimers';

export function AdminPage() {
  const { admin } = useServices();
  const store = useMemo(() => createQuestionStore(admin), [admin]);
  const state = useStore(store);
  const [tab, setTab] = useState<'details' | 'files' | 'tests'>('details');
  const [section, setSection] = useState<'questions' | 'timers'>('questions');
  useEffect(() => { void store.getState().initialize(); return () => store.getState().dispose(); }, [store]);
  useEffect(() => {
    if (!state.dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state.dirty]);
  const leave = () => !state.dirty || window.confirm('Discard unsaved question changes?');
  const readOnly = !!state.selected?.published || !!state.selected?.locked || !!state.selected?.deleted;
  const pages = Math.max(1, Math.ceil((state.questions?.pageInfo.total ?? 0) / 25));
  return <div className="mx-auto max-w-6xl space-y-4 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">Administration</h2><p className="text-sm text-dim">Questions and participant timers</p></div>
      {section === 'questions' && <button type="button" className="btn btn-primary" disabled={!state.eventId || state.busy} onClick={() => { if (leave()) { state.create(); setTab('details'); } }}>New question</button>}
    </div>
    <label className="block text-sm">Competition event<select className="input mt-1 max-w-xl" value={state.eventId}
      disabled={state.busy || state.dirty} onChange={event => void state.selectEvent(event.target.value)}>
      {state.events.map(event => <option key={event.id} value={event.id}>{event.name} — {event.status.toLowerCase()}</option>)}
    </select></label>
    {!state.loading && state.events.length === 0 && <p>No competition events are configured yet.</p>}
    {state.error && <div role="alert" className="whitespace-pre-wrap rounded border border-bad/40 p-3 text-sm text-bad">{state.error}
      {!state.draft && <button className="btn ml-2" onClick={() => void state.initialize()}>Retry</button>}</div>}
    {state.notice && <p role="status" className="text-sm text-ok">{state.notice}</p>}
    <nav aria-label="Administration sections" className="flex gap-2 border-b border-line pb-3">
      {(['questions', 'timers'] as const).map(value => <button key={value} className={`btn ${section === value ? 'btn-primary' : 'btn-ghost'}`}
        disabled={state.busy} aria-pressed={section === value} onClick={() => { if (leave()) { if (state.dirty) state.discard(); setSection(value); } }}>
        {value === 'questions' ? 'Questions' : 'Participants & timers'}</button>)}
    </nav>
    {section === 'timers' ? (state.eventId ? <ParticipantTimers key={state.eventId} eventId={state.eventId} /> : <p>Select an event to manage timers.</p>) :
    <div className="grid items-start gap-4 lg:grid-cols-[16rem_1fr]">
      <section aria-label="Question list" className="space-y-2">
        <h3 className="text-sm font-semibold">Questions</h3>
        <label className="flex items-center gap-2 text-xs text-dim"><input type="checkbox" checked={state.showDeleted} disabled={state.busy}
          onChange={event => { if (leave()) void state.deletedList(event.target.checked); }} />Show deleted questions</label>
        {state.loading && <p className="text-sm text-dim">Loading questions…</p>}
        {!state.loading && state.questions?.items.length === 0 && <p className="text-sm text-dim">{state.showDeleted ? 'No deleted questions.' : 'No questions yet. Create a draft to get started.'}</p>}
        {state.questions?.items.map(question => <button type="button" key={question.id} disabled={state.busy}
          className={'block w-full rounded border p-3 text-left ' + (state.selected?.id === question.id ? 'border-accent bg-accent/10' : 'border-line bg-panel')}
          onClick={() => { if (leave()) { void state.open(question.id); setTab('details'); } }}>
          <span className="block text-sm font-medium">{question.title}</span>
          <span className="block text-xs text-dim">{question.deleted ? 'Deleted' : question.published ? 'Published' : 'Draft'} · {question.runtime} · {question.publicTests} public / {question.hiddenTests} hidden</span>
        </button>)}
        {pages > 1 && <div className="flex items-center gap-2 text-xs">
          <button className="btn" disabled={state.page <= 1 || state.loading} onClick={() => void state.list(state.page - 1)}>Previous</button>
          <span>{state.page}/{pages}</span>
          <button className="btn" disabled={state.page >= pages || state.loading} onClick={() => void state.list(state.page + 1)}>Next</button>
        </div>}
      </section>
      <section aria-label="Question editor" className="min-w-0 space-y-3 rounded border border-line bg-panel p-4">
        {state.busy && !state.draft && <p role="status">Loading question…</p>}
        {!state.draft && !state.busy && <p className="text-sm text-dim">Select a question or create a new draft.</p>}
        {state.draft && <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{state.selected ? state.selected.title : 'New question draft'} {state.dirty && <span className="text-warn">· Unsaved</span>}</h3>
            <div className="flex flex-wrap gap-2">
              {state.selected && <button className="btn" disabled={state.busy} onClick={() => { if (leave()) state.copy(); }}>Copy as new draft</button>}
              {state.dirty && <button className="btn btn-ghost" disabled={state.busy} onClick={() => { if (leave()) state.discard(); }}>Discard changes</button>}
              <button className="btn btn-primary" disabled={state.busy || readOnly} onClick={() => void state.save()}>{state.busy ? 'Working…' : 'Save draft'}</button>
              {state.selected && !state.selected.deleted && <button className="btn" disabled={state.busy || state.dirty} onClick={() => void state.publish()}>{state.selected.published ? 'Unpublish' : 'Publish'}</button>}
              {state.selected && <button className={`btn ${state.selected.deleted ? '' : 'btn-danger'}`} disabled={state.busy || state.dirty}
                onClick={() => {
                  if (state.selected?.deleted) void state.archive(false);
                  else if (window.confirm(`Delete “${state.selected?.title}” from the arena? Participants will lose access. Saved code, submissions and scores are kept, and you can restore the question.`)) void state.archive(true);
                }}>{state.selected.deleted ? 'Restore question' : 'Delete question'}</button>}
            </div>
          </div>
          {state.selected?.deleted && <p className="text-xs text-warn">This question is deleted from the arena. Restore it as an unpublished draft to use it again.</p>}
          {state.selected?.locked ? <p className="rounded border border-warn/40 p-2 text-xs text-warn">Participant work exists. Starter files, test cases and points are protected. Copy this question into a new draft for changes.</p> :
            state.selected?.published && <p className="text-xs text-warn">Unpublish this question before editing it.</p>}
          <div role="tablist" aria-label="Question sections" className="flex gap-2 border-b border-line pb-2">
            {(['details', 'files', 'tests'] as const).map(section => <button key={section} type="button" role="tab" aria-selected={tab === section}
              className={'btn ' + (tab === section ? 'btn-primary' : 'btn-ghost')} onClick={() => setTab(section)}>
              {section === 'details' ? 'Question details' : section === 'files' ? 'Starter files' : 'Test cases'}
            </button>)}
          </div>
          <fieldset disabled={state.busy || readOnly} className="min-w-0">
            {tab === 'details' ? <QuestionDetails value={state.draft} change={state.change} /> :
              tab === 'files' ? <QuestionFiles value={state.draft} change={state.change} /> : <QuestionTests value={state.draft} change={state.change} />}
          </fieldset>
        </>}
      </section>
    </div>}
  </div>;
}
