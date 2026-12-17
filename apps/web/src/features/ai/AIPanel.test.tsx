import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AIPanel } from './AIPanel';
import { MentorMarkdown, safeReference } from './MentorMarkdown';
import { createAIStore } from './aiStore';
import { MockAIService } from '../../adapters/mock/mockAIService';
describe('compact mentor panel', () => {
  it('offers four primary modes with review and optimization grouped under Debug', async () => {
    const ai = new MockAIService(), conversation = vi.spyOn(ai, 'conversation');
    const store = createAIStore({ ai, challengeId: 'c', editor: { activePath: () => null, collectFiles: () => [], latestExecutionId: () => undefined } });
    render(<AIPanel store={store} />);
    await waitFor(() => expect(screen.getByLabelText('AI mode')).not.toBeDisabled());
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Understand', 'Hint', 'Debug', 'Language & Docs']);
    expect(screen.getByLabelText('AI mode')).toHaveValue('explain');
    fireEvent.change(screen.getByLabelText('AI mode'), { target: { value: 'debug' } });
    await waitFor(() => expect(conversation).toHaveBeenLastCalledWith({ challengeId: 'c', mode: 'debug' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edge cases' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Edge cases' }));
    await waitFor(() => expect(conversation).toHaveBeenLastCalledWith({ challengeId: 'c', mode: 'review' }));
    expect(screen.getByLabelText('AI mode')).toHaveValue('debug');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Complexity' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Complexity' }));
    await waitFor(() => expect(conversation).toHaveBeenLastCalledWith({ challengeId: 'c', mode: 'optimize' }));
    expect(screen.getByLabelText('AI mode')).toHaveValue('debug');
    await waitFor(() => expect(screen.getByLabelText('AI mode')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('AI mode'), { target: { value: 'syntax' } });
    await waitFor(() => expect(conversation).toHaveBeenLastCalledWith({ challengeId: 'c', mode: 'syntax' }));
    expect(screen.queryByRole('group', { name: 'Debug actions' })).not.toBeInTheDocument();
    expect(screen.queryByText('Apply patch')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });
  it.each(['review', 'optimize'] as const)('keeps an existing %s conversation accessible inside Debug', async mode => {
    const ai = new MockAIService();
    const store = createAIStore({ ai, challengeId: 'c', editor: { activePath: () => null, collectFiles: () => [], latestExecutionId: () => undefined } });
    await store.getState().switchMode(mode);
    render(<AIPanel store={store} />);
    await waitFor(() => expect(screen.getByLabelText('AI mode')).toBeEnabled());
    expect(screen.getByLabelText('AI mode')).toHaveValue('debug');
    expect(screen.getByRole('button', { name: mode === 'review' ? 'Edge cases' : 'Complexity' })).toHaveAttribute('aria-pressed', 'true');
  });
  it('does not render raw HTML, images or unapproved model links', () => {
    const { container } = render(<MentorMarkdown allowCopy={false} message={{ id: 'm', role: 'assistant', createdAt: '',
      content: '<script>alert(1)</script>\n\n![tracking](https://evil.test/x) [evil](javascript:alert) [unverified](https://evil.test) [Python](https://docs.python.org/3/library/functions.html)',
      references: [{ title: 'Python', url: 'https://docs.python.org/3/library/functions.html' }] }} />);
    expect(container.querySelector('script')).toBeNull(); expect(container.querySelector('img')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://docs.python.org/3/library/functions.html');
    expect(safeReference('https://docs.python.org.evil.test/')).toBe(false);
    expect(safeReference('http://localhost/')).toBe(false);
  });
});
