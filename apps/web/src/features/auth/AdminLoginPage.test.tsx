import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ServicesProvider } from '../../services/ServicesContext';
import { createServices } from '../../services/registry';
import { MockAuthService } from '../../adapters/mock/mockAuthService';
import { AuthProvider } from './AuthProvider';
import { RequireAdmin } from '../../app/guards';
function setup() {
  const auth = new MockAuthService();
  const login = vi.spyOn(auth, 'adminLogin');
  render(<ServicesProvider services={{ ...createServices(), auth }}><AuthProvider><MemoryRouter initialEntries={['/admin']}>
    <Routes><Route element={<RequireAdmin />}><Route path="/admin" element={<p>Admin controls</p>} /></Route></Routes>
  </MemoryRouter></AuthProvider></ServicesProvider>);
  return login;
}
describe('separate administrator entry', () => {
  it('opens the password form directly at /admin without participant login', async () => {
    setup(); expect(await screen.findByRole('heading', { name: 'Administrator access' })).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.queryByLabelText('Registration ID')).not.toBeInTheDocument();
  });
  it('uses the dedicated administrator service and clears a rejected password', async () => {
    const login = setup(); await userEvent.type(await screen.findByLabelText('Admin username'), 'organizer');
    await userEvent.type(screen.getByLabelText('Password'), 'test-only-password');
    await userEvent.click(screen.getByRole('button', { name: 'Access administration' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith('organizer', 'test-only-password'));
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable'); expect(screen.getByLabelText('Password')).toHaveValue('');
  });
});
