import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminPage } from '../features/admin/AdminPage';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { LeaderboardPage } from '../features/leaderboard/LeaderboardPage';
import { SubmissionsPage } from '../features/results/SubmissionsPage';
import { WorkspacePage } from '../features/workspace/WorkspacePage';
import { AppShell } from './AppShell';
import { RequireAdmin, RequireAuth } from './guards';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        {/* The workspace uses the whole viewport and has its own header. */}
        <Route path="/challenges/:challengeId" element={<WorkspacePage />} />
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="/submissions/:submissionId?" element={<SubmissionsPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<AdminPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
