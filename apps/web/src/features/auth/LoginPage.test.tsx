import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ServicesProvider } from '../../services/ServicesContext';
import { AuthProvider } from './AuthProvider';
import { LoginPage } from './LoginPage';
import { createServices } from '../../services/registry';
import { MockAuthService } from '../../adapters/mock/mockAuthService';
function renderEntry(auth = new MockAuthService()) {
  return render(<ServicesProvider services={{ ...createServices(), auth }}><AuthProvider>
    <MemoryRouter initialEntries={[{ pathname: '/start', state: { from: '/challenges/old' } }]}><Routes>
      <Route path="/start" element={<LoginPage />} /><Route path="/" element={<p>dashboard</p>} />
    </Routes></MemoryRouter></AuthProvider></ServicesProvider>);
}
describe('Agentra terminal entry', () => {
  it('starts with the name prompt and no password or admin controls', async () => {
    renderEntry(); expect(await screen.findByLabelText('Your name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument(); expect(screen.getByText('Meet Agentra')).toBeInTheDocument();
  });
  it('asks for registration after the name and validates invalid IDs', async () => {
    renderEntry(); await userEvent.type(await screen.findByLabelText('Your name'), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(screen.getByLabelText('Registration ID')).toHaveFocus();
    await userEvent.type(screen.getByLabelText('Registration ID'), '!!'); await userEvent.click(screen.getByRole('button', { name: /Review instructions/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Registration ID');
  });
  it('shows the briefing before starting the first session, then enters the dashboard', async () => {
    const auth = new MockAuthService(), enter = vi.spyOn(auth, 'enter');
    renderEntry(auth); await userEvent.type(await screen.findByLabelText('Your name'), 'Asha Kumar');
    await userEvent.click(screen.getByRole('button', { name: /Continue/ }));
    await userEvent.type(screen.getByLabelText('Registration ID'), 'NEW-12345'); await userEvent.click(screen.getByRole('button', { name: /Review instructions/ }));
    expect(screen.getByRole('heading', { name: 'Before you enter the arena' })).toHaveFocus();
    expect(screen.getByText('One hour. Your own starting time.')).toBeInTheDocument();
    expect(enter).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Start my arena/ }));
    await waitFor(() => expect(screen.getByText('dashboard')).toBeInTheDocument());
    expect(enter).toHaveBeenCalledTimes(1);
    expect(enter).toHaveBeenCalledWith('Asha Kumar', 'NEW-12345');
  });
  it('preserves details when returning from the briefing to edit them', async () => {
    renderEntry(); await userEvent.type(await screen.findByLabelText('Your name'), 'Asha Kumar{Enter}');
    await userEvent.type(screen.getByLabelText('Registration ID'), 'NEW-12345{Enter}');
    await userEvent.click(screen.getByRole('button', { name: /Edit details/ }));
    expect(screen.getByLabelText('Registration ID')).toHaveValue('NEW-12345');
    await userEvent.click(screen.getByRole('button', { name: 'Edit name' }));
    expect(screen.getByLabelText('Your name')).toHaveValue('Asha Kumar');
  });
  it('keeps the briefing and details available when session creation fails', async () => {
    const auth = new MockAuthService(); vi.spyOn(auth, 'enter').mockRejectedValueOnce(new Error('Connection unavailable. Try again.'));
    renderEntry(auth); await userEvent.type(await screen.findByLabelText('Your name'), 'Asha Kumar{Enter}');
    await userEvent.type(screen.getByLabelText('Registration ID'), 'NEW-12345{Enter}');
    await userEvent.click(screen.getByRole('button', { name: /Start my arena/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Connection unavailable');
    expect(screen.getByRole('button', { name: /Start my arena/ })).toBeEnabled();
    expect(screen.getByText('NEW-12345')).toBeInTheDocument();
  });
  it('supports Enter and editing the earlier name', async () => {
    renderEntry(); await userEvent.type(await screen.findByLabelText('Your name'), 'Asha{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Edit name' }));
    expect(screen.getByLabelText('Your name')).toHaveValue('Asha');
  });
});
