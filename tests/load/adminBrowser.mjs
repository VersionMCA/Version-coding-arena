import { enterParticipant, enterAdmin } from './browserEntry.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { sleep } from './executionHarness.mjs';

export async function adminBrowser(h) {
  const preview = spawn(process.execPath, [resolve('apps/web/node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4188', '--strictPort'], {
    cwd: resolve('apps/web'), env: { ...process.env, ARENA_API_ORIGIN: h.base.replace('/api/v1', '') }, stdio: 'ignore', windowsHide: true,
  });
  let browser;
  const title = 'Browser question ' + h.run;
  const secret = 'private-browser-' + h.run;
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch('http://127.0.0.1:4188')).ok) break; } catch { /* Preview startup. */ }
      if (preview.exitCode !== null) throw Error('Admin preview failed to start.');
      await sleep(250);
    }
    browser = await chromium.launch({ headless: true, executablePath: process.env.PW_CHROMIUM_PATH ||
      (process.platform === 'win32' ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' : undefined) });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(30000);
    await page.goto('http://127.0.0.1:4188/admin');
    await enterAdmin(page);
    await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
    await page.getByRole('link', { name: 'Admin', exact: true }).click();
    await page.getByRole('heading', { name: 'Administration', exact: true }).waitFor();
    await page.getByRole('button', { name: 'New question', exact: true }).click();
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.getByLabel('Summary', { exact: true }).fill('Echo text using two Python files.');
    await page.getByLabel('Problem description').fill('Read stdin and print exactly the same text.');
    await page.getByRole('tab', { name: 'Starter files', exact: true }).click();
    await page.getByLabel('Runtime', { exact: true }).selectOption('python');
    assert.equal(await page.getByLabel('Entry file', { exact: true }).inputValue(), 'main.py');
    await page.getByRole('region', { name: 'Starter file 1', exact: true }).getByLabel('Starter code').fill('import sys\nfrom helper import answer\nprint(answer(sys.stdin.read().strip()))\n');
    await page.getByRole('button', { name: 'Add starter file' }).click();
    const helper = page.getByRole('region', { name: 'Starter file 2', exact: true });
    await helper.getByLabel('File path').fill('helper.py');
    await helper.getByLabel('Starter code').fill('def answer(text):\n    return text\n');
    await page.getByRole('tab', { name: 'Test cases', exact: true }).click();
    await page.getByRole('button', { name: 'Add public sample' }).click();
    const sample = page.getByRole('region', { name: 'Test case 1', exact: true });
    await sample.getByLabel('Input', { exact: true }).fill('hello');
    await sample.getByLabel('Expected output', { exact: true }).fill('hello');
    await page.getByRole('button', { name: 'Add hidden test' }).click();
    const hidden = page.getByRole('region', { name: 'Test case 2', exact: true });
    assert.equal(await hidden.getByLabel('Visibility').inputValue(), 'hidden');
    await hidden.getByLabel('Input', { exact: true }).fill(secret);
    await hidden.getByLabel('Expected output', { exact: true }).fill(secret);
    await hidden.getByLabel('Weight').fill('3');
    const posted = page.waitForResponse(response => response.url().endsWith('/admin/questions') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    const response = await posted;
    assert.equal(response.status(), 201);
    const saved = (await response.json()).data;
    h.challenges.push({ id: saved.id });
    await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
    await page.reload();
    await page.getByRole('region', { name: 'Question list', exact: true }).getByRole('button').filter({ hasText: title }).click();
    await page.getByRole('tab', { name: 'Test cases', exact: true }).click();
    assert.ok(await page.getByRole('region', { name: 'Test case 2', exact: true }).getByLabel('Input', { exact: true }).inputValue() === secret);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Question published.' }).waitFor();
    const participantView = await h.request('/challenges/' + saved.id, h.tokens[5]);
    assert.equal(participantView.status, 200);
    assert.equal(participantView.data.samples.length, 1);
    assert.ok(!JSON.stringify(participantView).includes(secret));
    assert.equal((await h.request('/admin/questions/' + saved.id, h.tokens[5])).status, 403);
    await page.getByRole('tab', { name: 'Question details', exact: true }).click();
    await page.screenshot({ path: resolve('test-results/admin-question.png'), fullPage: true });
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.goto('http://127.0.0.1:4188/start');
    await enterParticipant(page, h.participants[5]);
    await page.getByRole('heading', { name: 'Challenges', exact: true }).waitFor();
    await page.goto('http://127.0.0.1:4188/challenges/' + saved.id);
    await page.getByRole('tab', { name: /main.py/ }).waitFor();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Judging complete' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/challenges/' + saved.id);
    await page.getByLabel('Submission score').filter({ hasText: '100 / 100' }).waitFor();
    await page.getByRole('heading', { name: 'Hidden tests: 1/1 passed', exact: true }).waitFor();
    assert.ok(!(await page.content()).includes(secret), 'Private admin values leaked into participant DOM.');
  } finally {
    await browser?.close();
    if (preview.exitCode === null) { const stopped = once(preview, 'exit'); preview.kill(); await stopped; }
  }
}
