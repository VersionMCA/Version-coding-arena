import { enterParticipant, enterAdmin } from './browserEntry.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { sleep } from './executionHarness.mjs';

export async function timerAdminBrowser(h) {
  const preview = spawn(process.execPath, [resolve('apps/web/node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4188', '--strictPort'], {
    cwd: resolve('apps/web'), env: { ...process.env, ARENA_API_ORIGIN: h.base.replace('/api/v1', '') }, stdio: 'ignore', windowsHide: true,
  });
  let browser;
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch('http://127.0.0.1:4188')).ok) break; } catch { /* Preview startup. */ }
      if (preview.exitCode !== null) throw Error('Timer preview failed to start.');
      await sleep(250);
    }
    browser = await chromium.launch({ headless: true, executablePath: process.env.PW_CHROMIUM_PATH ||
      (process.platform === 'win32' ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' : undefined) });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage(); page.setDefaultTimeout(30000);
    const participant = [...h.participants].sort((a, b) => a.registrationId.localeCompare(b.registrationId))[0], challenge = h.challenges[1];
    await page.goto('http://127.0.0.1:4188/challenges/' + challenge.id);
    await enterParticipant(page, participant);
    await expect(page.getByRole('heading', { name: 'Challenges', exact: true })).toBeVisible();
    assert.equal(new URL(page.url()).pathname, '/', 'Fresh login must always open the dashboard.');
    await page.goto('http://127.0.0.1:4188/challenges/' + challenge.id);
    const editor = page.locator('.monaco-editor .view-lines').first();
    await expect(editor).toBeVisible(); await editor.click();
    await page.keyboard.press('Control+End'); await page.keyboard.type('\n# timer-ui-preserved');
    await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 8000 });
    const expired = new Date(Date.now() - 1000);
    await h.db.participantAttempt.update({ where: { eventId_participantId: { eventId: h.event.id, participantId: participant.id } },
      data: { startedAt: new Date(expired.getTime() - 3600000), endsAt: expired } });
    await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeDisabled({ timeout: 20000 });
    await expect(page.getByLabel('Time remaining', { exact: true })).toHaveText('0:00');

    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const adminPage = await adminContext.newPage();
    await adminPage.goto('http://127.0.0.1:4188/admin');
    await enterAdmin(adminPage);
    await adminPage.getByRole('link', { name: 'Admin', exact: true }).click();
    await adminPage.getByLabel('Competition event').selectOption(h.event.id);
    await adminPage.getByRole('button', { name: 'Participants & timers', exact: true }).click();
    const row = adminPage.getByRole('row').filter({ hasText: participant.registrationId });
    await expect(row).toBeVisible();
    adminPage.once('dialog', dialog => dialog.accept());
    await row.getByRole('button', { name: 'Reset timer for ' + participant.displayName, exact: true }).click();
    await expect(adminPage.getByRole('status').filter({ hasText: '1 timer restarted' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeEnabled({ timeout: 20000 });
    await expect(editor).toContainText('timer-ui-preserved');
    assert.equal(await page.locator('.monaco-editor').count(), 1);
    adminPage.once('dialog', dialog => dialog.accept());
    await adminPage.getByRole('button', { name: 'Reset all timers', exact: true }).click();
    await expect(adminPage.getByRole('status').filter({ hasText: 'timers restarted' })).toBeVisible();
    const timers = await h.db.participantAttempt.findMany({ where: { eventId: h.event.id } });
    assert.equal(new Set(timers.map(timer => timer.startedAt.toISOString())).size, 1);
    await adminPage.screenshot({ path: resolve('test-results/admin-participant-timers.png'), fullPage: true });

    await adminPage.getByRole('button', { name: 'Questions', exact: true }).click();
    const list = adminPage.getByRole('region', { name: 'Question list', exact: true });
    await list.getByRole('button').filter({ hasText: 'javascript' }).click();
    adminPage.once('dialog', dialog => dialog.accept());
    await adminPage.getByRole('button', { name: 'Delete question', exact: true }).click();
    await expect(adminPage.getByRole('status').filter({ hasText: 'Question deleted' })).toBeVisible();
    await adminPage.getByLabel('Show deleted questions').check();
    await list.getByRole('button').filter({ hasText: 'javascript' }).click();
    await adminPage.getByRole('button', { name: 'Restore question', exact: true }).click();
    await expect(adminPage.getByRole('status').filter({ hasText: 'Question restored as an unpublished draft.' })).toBeVisible();
    await page.reload(); await expect(editor).toBeVisible(); await editor.click(); await page.keyboard.press('Control+End');
    await expect(editor).toContainText('timer-ui-preserved');
  } finally {
    await browser?.close();
    if (preview.exitCode === null) { const stopped = once(preview, 'exit'); preview.kill(); await stopped; }
  }
}
