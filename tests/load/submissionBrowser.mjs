import { enterParticipant } from './browserEntry.mjs';
import assert from 'node:assert/strict';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { sleep } from './executionHarness.mjs';

export async function submissionBrowser(h, { hiddenCount = 1 } = {}) {
  if (os.freemem() < 512 * 1048576) throw Error('Browser verification requires at least 512 MiB available RAM.');
  const preview = spawn(process.execPath, [resolve('apps/web/node_modules/vite/bin/vite.js'), 'preview',
    '--host', '127.0.0.1', '--port', '4187', '--strictPort'], {
    cwd: resolve('apps/web'), env: { ...process.env, ARENA_API_ORIGIN: h.base.replace('/api/v1', '') },
    stdio: 'ignore', windowsHide: true,
  });
  let browser;
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch('http://127.0.0.1:4187')).ok) break; } catch { /* Preview startup. */ }
      if (preview.exitCode !== null) throw Error('Preview failed to start.');
      await sleep(250);
    }
    browser = await chromium.launch({ headless: true, executablePath: process.env.PW_CHROMIUM_PATH ||
      (process.platform === 'win32' ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' : undefined) });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(30000);
    await page.goto('http://127.0.0.1:4187/login');
    await enterParticipant(page, h.participants[3]);
    await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
    await page.goto('http://127.0.0.1:4187/challenges/' + h.challenges[1].id);
    await page.getByRole('tab', { name: /main.py/ }).waitFor();
    let submissions = 0;
    page.on('request', request => { if (request.url().endsWith('/submissions') && request.method() === 'POST') submissions++; });
    await page.route('**/api/v1/submissions', async route => {
      if (route.request().method() === 'POST') await sleep(500);
      await route.continue();
    });
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Submitting…', exact: true }).isDisabled(), true);
    assert.equal(new URL(page.url()).pathname, '/challenges/' + h.challenges[1].id);
    await page.getByRole('tab', { name: 'Submission results', exact: true }).waitFor();
    assert.equal(submissions, 1, 'One Submit click must create one submission request.');
    await page.getByRole('status').filter({ hasText: /Queued for judging|Judging public and hidden tests/ }).waitFor();
    await page.locator('.monaco-editor .view-lines').first().click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('\n# editing-during-judging');
    await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor();
    await page.reload();
    await page.getByRole('tab', { name: /main.py/ }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/challenges/' + h.challenges[1].id);
    await page.getByRole('status').filter({ hasText: 'Judging complete' }).waitFor();
    await page.getByText(`${3 + hiddenCount}/${3 + hiddenCount} tests passed`, { exact: true }).waitFor();
    await page.getByText('Hidden test 1', { exact: true }).waitFor();
    await page.getByRole('heading', { name: `Hidden tests: ${hiddenCount}/${hiddenCount} passed`, exact: true }).waitFor();
    await page.locator('summary').filter({ hasText: 'Public tests: 3/3 passed' }).click();
    await page.getByRole('heading', { name: 'Public tests: 3/3 passed', exact: true }).waitFor();
    await page.getByLabel('Submission score').filter({ hasText: '100 / 100' }).waitFor();
    assert.ok(!(await page.content()).includes('Sample data.'));
    assert.equal(submissions, 1, 'Refresh must resume the job without resubmitting.');
    await page.locator('.monaco-editor .view-lines').first().click();
    await page.keyboard.press('Control+End');
    assert.ok((await page.locator('.monaco-editor .view-lines').first().innerText()).includes('editing-during-judging'));
    const stored = await h.db.submission.findFirstOrThrow({ where: { participantId: h.participants[3].id }, select: { files: true } });
    assert.ok(stored.files.every(file => !file.content.includes('editing-during-judging')), 'Judging must use the accepted snapshot.');
    await page.locator('summary').filter({ hasText: 'Public tests: 3/3 passed' }).click();
    await page.getByLabel('Submission score').scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve('test-results/inline-submission.png') });
    await page.getByRole('link', { name: 'Back to dashboard', exact: true }).click();
    await page.getByRole('link', { name: 'Leaderboard', exact: true }).click();
    await page.getByRole('heading', { name: 'Leaderboard', exact: true }).waitFor();
    await page.getByRole('row').filter({ has: page.getByText('you', { exact: true }) }).getByRole('cell', { name: '100', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.waitForURL('**/start');
    await enterParticipant(page, h.participants[3]);
    await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
    await page.goto('http://127.0.0.1:4187/challenges/' + h.challenges[1].id);
    await page.getByRole('tab', { name: /main.py/ }).waitFor();
    await page.getByText(`${3 + hiddenCount}/${3 + hiddenCount} tests passed`, { exact: true }).waitFor();
  } finally {
    await browser?.close();
    if (preview.exitCode === null) { const stopped = once(preview, 'exit'); preview.kill(); await stopped; }
  }
}
