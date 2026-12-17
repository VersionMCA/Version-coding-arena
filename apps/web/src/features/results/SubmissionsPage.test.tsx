import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Submission, TestResult } from '@arena/shared';
import { ServicesProvider } from '../../services/ServicesContext';
import { createServices } from '../../services/registry';
import { SubmissionsPage } from './SubmissionsPage';
import { SubmissionResult } from './SubmissionResult';

function result(status: Submission['status'] = 'judged'): Submission {
  const results: TestResult[] = Array.from({ length: 9 }, (_, index) => ({
    testId: 'test-' + index, name: index < 3 ? 'Public test ' + index : 'private-fixture-name',
    isPublic: index < 3, durationMs: 12,
    status: index < 6 ? 'passed' : index === 6 ? 'failed' : index === 7 ? 'timeout' : 'error',
    input: 'private-input', expectedOutput: 'private-expected', actualOutput: 'private-actual', message: 'private-message',
  }));
  return { id: 's', participantId: 'p', challengeId: 'c', status, source: 'live', submittedAt: new Date().toISOString(),
    maxScore: 100, score: status === 'judged' ? 67 : undefined, passedTests: status === 'judged' ? 6 : 0,
    totalTests: status === 'judged' ? 9 : 0, results: status === 'judged' ? results : [] };
}

function show(get = vi.fn().mockResolvedValue(result()), list = vi.fn().mockResolvedValue([result()])) {
  const services = createServices();
  render(<ServicesProvider services={{ ...services, challenges: { ...services.challenges, list: async () => [] },
    submissions: { ...services.submissions, get, list } }}>
    <MemoryRouter initialEntries={['/submissions/s']}>
      <Routes><Route path="/submissions/:submissionId" element={<SubmissionsPage />} /></Routes>
    </MemoryRouter>
  </ServicesProvider>);
}

describe('official submission results', () => {
  it('embeds every hidden verdict and score without a navigation link', () => {
    render(<MemoryRouter><SubmissionResult submission={result()} title="Challenge" embedded /></MemoryRouter>);
    expect(screen.getByLabelText('Submission score')).toHaveTextContent('67 / 100');
    expect(screen.queryByRole('link', { name: 'Back to challenge' })).not.toBeInTheDocument();
    const hidden = screen.getByRole('region', { name: 'Hidden test results' });
    expect(within(hidden).getAllByRole('listitem')).toHaveLength(6);
    expect(within(hidden).getAllByText('Passed', { exact: true })).toHaveLength(3);
    expect(within(hidden).getByText('Failed')).toBeInTheDocument();
    expect(within(hidden).getByText('Time limit exceeded')).toBeInTheDocument();
    expect(within(hidden).getByText('Error', { exact: true })).toBeInTheDocument();
  });
  it('shows the backend score, separate test counts and each hidden verdict without private data', async () => {
    show();
    const hidden = await screen.findByRole('region', { name: 'Hidden test results' });
    expect(screen.getByLabelText('Submission score')).toHaveTextContent('67 / 100');
    expect(screen.getByText('6/9 tests passed')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Public tests: 3/3 passed' })).toBeInTheDocument();
    expect(within(hidden).getByRole('heading', { name: 'Hidden tests: 3/6 passed' })).toBeInTheDocument();
    expect(within(hidden).getAllByRole('listitem')).toHaveLength(6);
    expect(within(hidden).getAllByText('Passed', { exact: true })).toHaveLength(3);
    for (const label of ['Failed', 'Time limit exceeded', 'Error']) expect(within(hidden).getByText(label)).toBeInTheDocument();
    for (const secret of ['private-fixture-name', 'private-input', 'private-expected', 'private-actual', 'private-message']) {
      expect(hidden).not.toHaveTextContent(secret);
    }
    expect(screen.getByRole('link', { name: 'Back to challenge' })).toHaveAttribute('href', '/challenges/c');
  });

  it('polls queued judging to completion and shows no invented zero score or test results while waiting', async () => {
    const queued = result('queued');
    const get = vi.fn().mockResolvedValueOnce(queued).mockResolvedValue(result());
    show(get, vi.fn().mockResolvedValueOnce([queued]).mockResolvedValue([result()]));
    expect(await screen.findByRole('status')).toHaveTextContent('Queued for judging');
    expect(screen.getByLabelText('Submission score')).toHaveTextContent('calculating');
    expect(screen.queryByText('0/0 tests passed')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Hidden test results' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Judging complete'), { timeout: 4000 });
    expect(screen.getByLabelText('Submission score')).toHaveTextContent('67 / 100');
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('shows a failed job without fabricating a score or test outcomes', async () => {
    const failed = { ...result('failed'), message: 'Judging was interrupted. Submit again.' };
    show(vi.fn().mockResolvedValue(failed), vi.fn().mockResolvedValue([failed]));
    expect(await screen.findByRole('status')).toHaveTextContent('Judging failed');
    expect(screen.getByLabelText('Submission score')).toHaveTextContent('unavailable');
    expect(screen.getByRole('alert')).toHaveTextContent('Judging was interrupted');
    expect(screen.queryByRole('region', { name: 'Hidden test results' })).not.toBeInTheDocument();
  });
});
