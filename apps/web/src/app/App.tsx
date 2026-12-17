import { Navigate, Route, Routes } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { LeaderboardPage } from '../features/leaderboard/LeaderboardPage';
import { SubmissionsPage } from '../features/results/SubmissionsPage';
import { WorkspacePage } from '../features/workspace/WorkspacePage';
import { AppShell } from './AppShell';
import { RequireAdmin, RequireAuth } from './guards';
const AdminPage = lazy(() => import('../features/admin/AdminPage').then(module => ({ default: module.AdminPage })));

export function App() {
  return (
    <Routes>
      <Route path="/start" element={<LoginPage />} />
      <Route path="/login" element={<Navigate to="/start" replace />} />
      <Route element={<RequireAdmin />}>
        <Route element={<AppShell />}>
          <Route path="/admin" element={<Suspense fallback={<p role="status" className="p-4">Loading administration…</p>}><AdminPage /></Suspense>} />
        </Route>
      </Route>
      <Route element={<RequireAuth />}>
        {/* The workspace uses the whole viewport and has its own header. */}
        <Route path="/challenges/:challengeId" element={<WorkspacePage />} />
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="/submissions/:submissionId?" element={<SubmissionsPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
