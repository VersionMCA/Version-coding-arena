import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthProvider';
import { AdminLoginPage } from '../features/auth/AdminLoginPage';

export function RequireAuth() {
  const { session } = useAuth();
  if (!session) return <Navigate to="/start" replace />;
  return <Outlet />;
}

export function RequireAdmin() {
  const { session } = useAuth();
  if (session?.participant.role !== 'admin') return <AdminLoginPage />;
  return <Outlet />;
}
