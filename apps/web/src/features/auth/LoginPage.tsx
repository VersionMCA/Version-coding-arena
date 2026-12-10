import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { IconLogo } from '../../components/icons';
import { useAuth } from './AuthProvider';

export function LoginPage() {
  const { session, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [registrationId, setRegistrationId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(registrationId);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== '/login' ? from : '/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center gap-2.5">
          <IconLogo width={28} height={28} />
          <div>
            <h1 className="text-lg font-semibold leading-tight tracking-tight">Version Coding Arena</h1>
            <p className="text-sm text-dim">Sign in to join the competition.</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-3 rounded border border-line bg-panel p-4" noValidate>
          <div>
            <label htmlFor="registrationId" className="mb-1 block text-sm text-dim">Registration ID</label>
            <input
              id="registrationId"
              className="input font-mono"
              value={registrationId}
              onChange={(e) => setRegistrationId(e.target.value)}
              placeholder="VAI-1001"
              autoComplete="username"
              autoCapitalize="characters"
              spellCheck={false}
              autoFocus
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'login-error' : 'login-hint'}
            />
            <p id="login-hint" className="mt-1 text-xs text-faint">Your ID is printed on your event badge.</p>
          </div>
          {error && (
            <p id="login-error" role="alert" className="text-sm text-bad">{error}</p>
          )}
          <button type="submit" className="btn btn-primary w-full justify-center !py-1.5" disabled={busy || !registrationId.trim()}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="mt-3 text-xs text-faint">
          Demo build: use any of VAI-1001 to VAI-1010. Organizer shell: ADMIN-001.
        </p>
      </div>
    </div>
  );
}
