import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ServicesProvider } from '../../services/ServicesContext';
import { AuthProvider } from './AuthProvider';
import { LoginPage } from './LoginPage';

function renderLogin() {
  return render(
    <ServicesProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<p>dashboard</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ServicesProvider>,
  );
}

describe('LoginPage', () => {
  it('disables submit until an id is typed', () => {
    renderLogin();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
  });
  it('shows an actionable error for unknown ids', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText('Registration ID'), 'VAI-9999');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not registered');
  });
  it('navigates to the dashboard on success', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText('Registration ID'), 'vai-1002');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByText('dashboard')).toBeInTheDocument());
  });
});
