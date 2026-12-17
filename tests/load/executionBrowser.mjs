import { enterParticipant } from './browserEntry.mjs';
import assert from 'node:assert/strict';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { sleep } from './executionHarness.mjs';

export async function browserRefresh(h, wait) {
  if (os.freemem() < 512 * 1048576) throw new Error('Browser refresh check deferred: less than 512 MiB host RAM available.');
  const preview = spawn(process.execPath, [resolve('apps/web/node_modules/vite/bin/vite.js'), 'preview',
    '--host', '127.0.0.1', '--port', '4187', '--strictPort'], {
    cwd: resolve('apps/web'), env: { ...process.env, ARENA_API_ORIGIN: h.base.replace('/api/v1', '') }, stdio: 'ignore', windowsHide: true,
  });
  let browser;
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch('http://127.0.0.1:4187')).ok) break; } catch { /* Preview startup. */ }
      if (preview.exitCode !== null) throw new Error('Preview server did not start.');
      await sleep(250);
    }
    browser = await chromium.launch({ headless: true, executablePath: process.env.PW_CHROMIUM_PATH ||
      (process.platform === 'win32' ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' : undefined) });
    const page = await browser.newPage();
    page.setDefaultTimeout(30000);
    await page.goto('http://127.0.0.1:4187/login');
    await enterParticipant(page, h.participants[1]);
    await page.getByRole('heading', { name: 'Challenges' }).waitFor();
    await page.goto('http://127.0.0.1:4187/challenges/' + h.challenges[1].id);
    await page.getByRole('tab', { name: /main.py/ }).waitFor();
    await page.locator('.monaco-editor .view-lines').first().click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('import time\ntime.sleep(1)\n' + h.challenges[1].files[0].content);
    const accepted = page.waitForResponse(r => r.url().endsWith('/executions') && r.request().method() === 'POST');
    const began = performance.now();
    await page.getByRole('button', { name: 'Run samples', exact: true }).click();
    const response = await accepted;
    assert.equal(response.status(), 202);
    const body = await response.json();
    await page.reload();
    await page.getByRole('tab', { name: /main.py/ }).waitFor();
    const result = await wait({ response: body, index: 1, began, challenge: 'python' });
    assert.equal(result.successful, true, 'Run must finish after its browser disconnects.');
    await page.getByRole('button', { name: 'Run samples', exact: true }).click();
    await page.getByText('3/3 passed', { exact: true }).waitFor();
  } finally {
    await browser?.close();
    preview.kill();
  }
}
