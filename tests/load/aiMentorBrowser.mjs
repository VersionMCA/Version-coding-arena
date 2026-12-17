import { enterParticipant } from './browserEntry.mjs';
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function aiMentorBrowser({ origin, participant, questionId, inputs, setDelay }) {
  const preview = spawn(process.execPath, [fileURLToPath(new URL('../../apps/web/node_modules/vite/bin/vite.js', import.meta.url)), 'preview', '--host', '127.0.0.1', '--port', '4189', '--strictPort'],
    { cwd: fileURLToPath(new URL('../../apps/web', import.meta.url)), env: { ...process.env, ARENA_API_ORIGIN: origin }, stdio: 'ignore', windowsHide: true });
  let browser;
  try {
    for (let i = 0; i < 80; i++) { try { if ((await fetch('http://127.0.0.1:4189')).ok) break; } catch { /* preview starting */ }
      if (preview.exitCode !== null) throw Error('AI browser preview failed to start.'); await sleep(100); }
    browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH ?? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto('http://127.0.0.1:4189/login');
    await enterParticipant(page, participant);
    await page.waitForURL('http://127.0.0.1:4189/'); await page.goto('http://127.0.0.1:4189/challenges/' + questionId);
    await page.locator('.monaco-editor .view-lines').first().waitFor();
    const panel = page.getByRole('region', { name: 'AI assistant', exact: true });
    const mode = panel.getByLabel('AI mode');
    await mode.selectOption('debug');
    await page.locator('.monaco-editor .view-lines').first().click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n# BROWSER_UNSAVED_AI');
    await panel.getByLabel('Message to the AI assistant').fill('Check the expression.'); await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await panel.getByText('one boundary', { exact: true }).waitFor();
    assert.ok(inputs.at(-1).context.includes('BROWSER_UNSAVED_AI'));
    await page.reload(); await expect(mode).toHaveValue('debug'); await panel.getByText('one boundary', { exact: true }).waitFor();
    await panel.getByRole('button', { name: 'Clear chat' }).click(); await expect(panel.getByText('one boundary', { exact: true })).toHaveCount(0);
    setDelay(600);
    await panel.getByLabel('Message to the AI assistant').fill('Check my current expression again.'); await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await panel.getByRole('button', { name: 'Stop generation' }).waitFor(); await page.reload();
    await expect(mode).toHaveValue('debug'); await panel.getByText('one boundary', { exact: true }).waitFor(); setDelay(15);
    await mode.selectOption('syntax');
    assert.equal(await panel.getByText('one boundary', { exact: true }).count(), 0);
    await panel.getByLabel('Message to the AI assistant').fill('What is a list?'); await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await panel.getByText('one boundary', { exact: true }).waitFor();
    assert.ok(!inputs.at(-1).context.includes('BROWSER_UNSAVED_AI'));
    await panel.getByRole('button', { name: 'Clear chat' }).click();
    await expect(panel.getByText('one boundary', { exact: true })).toHaveCount(0);
    setDelay(900);
    await panel.getByLabel('Message to the AI assistant').fill('Explain a tuple.'); await panel.getByRole('button', { name: 'Send', exact: true }).click();
    await panel.getByRole('button', { name: 'Stop generation' }).click();
    await panel.getByText(/refunded/i).first().waitFor();
    setDelay(15);
    await page.screenshot({ path: 'test-results/ai-mentor-browser.png', fullPage: true });
  } finally { await browser?.close(); preview.kill(); }
}
