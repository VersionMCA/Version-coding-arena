import { useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider';
export function AdminLoginPage() {
  const { adminLogin } = useAuth();
  const [username, setUsername] = useState(''), [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy) return; setBusy(true); setError('');
    try { await adminLogin(username.trim(), password); setPassword(''); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Administrator access failed.'); setPassword(''); }
    finally { setBusy(false); }
  };
  return <div className="flex h-full items-center justify-center bg-bg p-5">
    <form className="w-full max-w-sm space-y-4 rounded-lg border border-line bg-panel p-6" onSubmit={event => void submit(event)}>
      <div><p className="font-mono text-xs text-accent">VERSION // CONTROL ROOM</p><h1 className="mt-2 text-xl font-semibold">Administrator access</h1><p className="mt-1 text-xs text-dim">Manage the arena, participants and Agentra.</p></div>
      <label className="block text-sm">Admin username<input className="input mt-1" autoComplete="username" value={username} maxLength={80} onChange={event => setUsername(event.target.value)} required /></label>
      <label className="block text-sm">Password<input className="input mt-1" type="password" autoComplete="current-password" value={password} maxLength={256} onChange={event => setPassword(event.target.value)} required /></label>
      {error && <p role="alert" className="text-xs text-bad">{error}</p>}
      <button className="btn btn-primary w-full justify-center" disabled={busy || !username.trim() || !password}>{busy ? 'Checking access…' : 'Access administration'}</button>
      <a href="/" className="block text-center text-xs text-dim hover:text-ink">Back to participant arena</a>
    </form>
  </div>;
}
