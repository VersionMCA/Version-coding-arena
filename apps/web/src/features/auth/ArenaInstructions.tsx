import { useEffect, useRef } from 'react';

interface Props {
  displayName: string;
  registrationId: string;
  busy: boolean;
  error: string;
  onBack(): void;
  onStart(): void;
}

const STEPS = [
  { title: 'Choose your challenge', text: 'Start with an easy question or choose any order. You can return to the dashboard and switch questions at any time.' },
  { title: 'Explore the supplied files', text: 'Use Project files beside the editor to open each file. Locked files are read-only. Work in the supplied files; creating new files is not allowed.' },
  { title: 'Run, then submit', text: 'Run checks the public samples. Submit checks public and hidden tests and shows your score here in the editor. Hidden inputs and expected outputs stay private.' },
  { title: 'Keep your best score', text: 'Partial credit depends on the tests you pass. Your best judged score for each question counts, so a weaker later submission will not lower your total.' },
  { title: 'Ask Agentra when you need help', text: 'Use Understand, Hint, Debug or Language & Docs. Debug includes edge-case and complexity checks. Your allowance is shared across questions; AI use does not deduct marks.' },
  { title: 'Watch the save status', text: 'Edits save automatically. If you go offline, keep this browser’s site data and reconnect so your changes can sync. Do not clear site data during the arena.' },
];

export function ArenaInstructions({ displayName, registrationId, busy, error, onBack, onStart }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <div className="h-full overflow-y-auto bg-bg px-4 py-6 sm:px-8 sm:py-8">
    <main className="mx-auto w-full max-w-4xl overflow-hidden rounded-xl border border-line bg-panel shadow-xl" aria-labelledby="instructions-title">
      <header className="border-b border-line p-5 sm:px-7">
        <p className="font-mono text-xs tracking-wider text-accent">VERSION / ARENA · QUICK BRIEFING</p>
        <h1 ref={heading} id="instructions-title" tabIndex={-1} className="mt-2 text-2xl font-semibold tracking-tight">Before you enter the arena</h1>
        <p className="mt-2 text-sm text-dim">Ready, {displayName}? Here’s how to code, get help and earn points.</p>
        <p className="mt-1 font-mono text-xs text-faint">{registrationId}</p>
      </header>
      <ol className="grid gap-4 p-5 sm:grid-cols-2 sm:px-7">
        {STEPS.map((step, index) => <li key={step.title} className="flex gap-3">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-accent/30 bg-accent/10 font-mono text-xs text-accent">{index + 1}</span>
          <div><h2 className="text-sm font-semibold">{step.title}</h2><p className="mt-1 text-xs leading-5 text-dim">{step.text}</p></div>
        </li>)}
      </ol>
      <footer className="space-y-4 border-t border-line bg-bg/40 p-5 sm:px-7">
        <div className="rounded-lg border border-accent/30 bg-accent/5 px-4 py-3 text-sm">
          <p className="font-semibold">One hour. Your own starting time.</p>
          <p className="mt-1 text-xs leading-5 text-dim">Your first entry starts the timer when you select Start my arena. Reading these instructions does not use your first hour. If you have already started, returning does not pause or restart your timer.</p>
        </div>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        {busy && <p role="status" className="text-xs text-accent">Preparing your arena session…</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onBack}>← Edit details</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={onStart}>{busy ? 'Starting…' : 'Start my arena →'}</button>
        </div>
      </footer>
    </main>
  </div>;
}
