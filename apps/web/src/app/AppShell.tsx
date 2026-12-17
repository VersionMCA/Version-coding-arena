import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { IconLogo } from '../components/icons';
import { useAuth } from '../features/auth/AuthProvider';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded px-2.5 py-1 text-sm ${isActive ? 'bg-raised text-ink' : 'text-dim hover:text-ink'}`;

export function AppShell() {
  const { session, logout } = useAuth();
  const [error, setError] = useState('');
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-11 shrink-0 items-center gap-4 border-b border-line bg-panel px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <IconLogo />
          <span>Version Coding Arena</span>
        </Link>
        <nav className="flex items-center gap-1" aria-label="Primary">
          <NavLink to="/" end className={linkClass}>Dashboard</NavLink>
          <NavLink to="/submissions" className={linkClass}>Submissions</NavLink>
          <NavLink to="/leaderboard" className={linkClass}>Leaderboard</NavLink>
          {session?.participant.role === 'admin' && <NavLink to="/admin" className={linkClass}>Admin</NavLink>}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <span className="text-dim">
            {session?.participant.displayName} {session?.participant.role === 'participant' && <span className="font-mono text-xs text-faint">{session.participant.registrationId}</span>}
          </span>
          {error && <span role="alert" className="text-bad">{error}</span>}
          <button type="button" className="btn btn-ghost" onClick={() => void logout().catch(() => setError('Sign out failed. Try again.'))}>Sign out</button>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
