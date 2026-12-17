import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { participantNameSchema, registrationIdSchema } from '@arena/shared';
import { useAuth } from './AuthProvider';
import { ArenaInstructions } from './ArenaInstructions';

export function LoginPage() {
  const { session, enter } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(''), [registrationId, setRegistrationId] = useState('');
  const [step, setStep] = useState<'name' | 'registration' | 'instructions'>('name');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, [step]);
  if (session) return <Navigate to={session.participant.role === 'admin' ? '/admin' : '/'} replace />;
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy) return; setError('');
    if (step === 'name') {
      const name = displayName.trim().replace(/\s+/g, ' ');
      const parsedName = participantNameSchema.safeParse(name);
      if (!parsedName.success) { setError(parsedName.error.issues[0]?.message ?? 'Check your name.'); return; }
      setDisplayName(name); setStep('registration'); return;
    }
    const parsed = registrationIdSchema.safeParse(registrationId);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check your registration ID.'); return; }
    setRegistrationId(parsed.data); setStep('instructions');
  };
  const start = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await enter(displayName, registrationId); navigate('/', { replace: true }); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not start your arena. Try again.'); }
    finally { setBusy(false); }
  };
  if (step === 'instructions') return <ArenaInstructions displayName={displayName} registrationId={registrationId} busy={busy} error={error}
    onBack={() => { setError(''); setStep('registration'); }} onStart={() => void start()} />;
  return <div className="entry-screen flex min-h-full items-center justify-center bg-bg p-4 sm:p-8">
    <main className="w-full max-w-2xl overflow-hidden rounded-xl border border-line bg-panel shadow-2xl">
      <header className="flex items-center justify-between border-b border-line px-5 py-3 font-mono text-[11px] text-dim sm:px-7">
        <span><span className="text-accent">&gt;_</span> VERSION / ARENA</span><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-ok" />ENTRY TERMINAL</span>
      </header>
      <div className="space-y-6 p-5 font-mono sm:p-8">
        <div className="space-y-2 text-xs leading-6 text-dim"><p><span className="text-accent">agentra@version</span><span className="text-faint">:~$</span> arena --start</p>
          <p className="text-ok">[ready] workspace · sample tests · Agentra</p></div>
        <div><p className="mb-2 text-xs uppercase tracking-[0.18em] text-accent">Meet Agentra</p>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Your arena starts here.</h1>
          <p className="mt-3 max-w-lg text-xs leading-6 text-dim">I’m Agentra, your coding mentor. Enter two quick details, read the briefing, then start when you’re ready. No advance registration or participant password.</p></div>
        <div className="space-y-3 border-t border-line pt-5 text-sm">
          {step === 'registration' && <div className="flex items-center justify-between gap-3"><p className="min-w-0 break-words text-dim"><span className="text-ok">✓</span> name <span className="text-ink">{displayName}</span></p>
            <button className="shrink-0 text-[11px] text-faint hover:text-accent" disabled={busy} onClick={() => { setError(''); setStep('name'); }}>Edit name</button></div>}
          <form onSubmit={event => void submit(event)} className="space-y-4" noValidate>
            <label htmlFor="arena-entry" className="block text-sm text-ink">{step === 'name' ? '01 / What should I call you?' : '02 / What is your registration ID?'}</label>
            <div className="flex items-center gap-3 rounded border border-line bg-bg px-3 focus-within:border-accent">
              <span aria-hidden="true" className="text-accent">❯</span>
              <input key={step} ref={input} id="arena-entry" aria-label={step === 'name' ? 'Your name' : 'Registration ID'} className="min-w-0 flex-1 border-0 bg-transparent py-3 text-sm text-ink outline-none"
                autoComplete={step === 'name' ? 'name' : 'username'} autoCapitalize={step === 'name' ? 'words' : 'characters'} spellCheck={false} maxLength={step === 'name' ? 80 : 24}
                value={step === 'name' ? displayName : registrationId} placeholder={step === 'name' ? 'Your name' : 'e.g. 205123001'} disabled={busy}
                aria-invalid={!!error} aria-describedby={error ? 'entry-error' : undefined} onChange={event => step === 'name' ? setDisplayName(event.target.value) : setRegistrationId(event.target.value)} />
            </div>
            {error && <p id="entry-error" role="alert" className="text-xs leading-5 text-bad">{error}</p>}
            {busy && <p role="status" className="text-xs text-accent">[connecting] Preparing your arena session…</p>}
            <div className="flex items-center justify-between gap-3"><span className="text-[10px] text-faint">{step === 'name' ? 'press Enter to continue' : 'next: instructions · timer has not started for new entries'}</span>
              <button className="btn btn-primary !px-4 !py-2 !text-xs" disabled={busy || !(step === 'name' ? displayName.trim() : registrationId.trim())}>{step === 'name' ? 'Continue ↵' : 'Review instructions →'}</button></div>
          </form>
        </div>
        <p className="border-t border-line pt-4 text-[10px] leading-5 text-faint">Your details and progress are saved automatically. Keep this browser’s site data to resume your arena.</p>
      </div>
    </main>
  </div>;
}
