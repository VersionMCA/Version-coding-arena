import { expect, test, type Page } from '@playwright/test';

import { workspaceFixture } from '../integration/workspace-fixture.mjs';
import { testAdmin } from '../integration/adminCredentials.mjs';

let fixture: Awaited<ReturnType<typeof workspaceFixture>>;
let eventBeforeTest: { id: string; status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'ENDED' } | null;
test.beforeEach(async () => {
  eventBeforeTest = null;
  fixture = await workspaceFixture();
  // Run controls now enforce personal deadlines: use a LIVE test arena, preserving its prior state.
  eventBeforeTest = await fixture.db.eventSession.findFirstOrThrow({
    select: { id: true, status: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
  await fixture.db.eventSession.update({ where: { id: eventBeforeTest.id }, data: { status: 'LIVE' } });
});
test.afterEach(async () => {
  try {
    if (eventBeforeTest) await fixture.db.eventSession.update({ where: { id: eventBeforeTest.id }, data: { status: eventBeforeTest.status } });
  } finally { await fixture?.close(); }
});

async function login(page: Page, id = fixture.participant.registrationId) {
  await page.goto('/login');
  await page.getByLabel('Your name').fill(fixture.participant.displayName);
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByLabel('Registration ID').fill(id);
  await page.getByRole('button', { name: /Review instructions/ }).click();
  await expect(page.getByRole('heading', { name: 'Before you enter the arena' })).toBeVisible();
  await page.getByRole('button', { name: /Start my arena/ }).click();
  await expect(page.getByRole('heading', { name: 'Challenges' })).toBeVisible();
}

async function openChallenge(page: Page, title: string) {
  await page.getByRole('row', { name: new RegExp(title) }).getByRole('link', { name: 'Open' }).click();
  await expect(page.getByRole('tab').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 30_000 });
}

const editorText = (page: Page) => page.locator('.monaco-editor .view-lines').first();

test('validates registration IDs and enters the arena', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Your name').fill('New Participant');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByLabel('Registration ID').fill('!!');
  await page.getByRole('button', { name: /Review instructions/ }).click();
  await expect(page.getByRole('alert')).toContainText('Registration ID');
  await login(page);
  await expect(page.getByText('Broken window sum')).toBeVisible();
  await expect(page.getByText('Top-K words')).toBeVisible();
  await expect(page.getByText('Cart checkout totals')).toBeVisible();
});

test('protected routes redirect to login', async ({ page }) => {
  await page.goto('/challenges/ch-cpp-window');
  await expect(page).toHaveURL(/\/start$/);
});

test('a fresh participant enters without preregistration and resumes the same hour', async ({ page }) => {
  const registrationId = 'NEW-' + fixture.participant.id.slice(-12).toUpperCase();
  try {
    expect(await fixture.db.participant.count({ where: { registrationId } })).toBe(0);
    await page.goto('/start');
    await expect(page.getByText('Meet Agentra', { exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/agentra-entry-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'test-results/agentra-entry-mobile.png', fullPage: true });
    await page.getByLabel('Your name').fill('Fresh Arena Participant'); await page.getByRole('button', { name: /Continue/ }).click();
    await page.getByLabel('Registration ID').fill(registrationId); await page.getByRole('button', { name: /Review instructions/ }).click();
    await expect(page.getByRole('heading', { name: 'Before you enter the arena' })).toBeVisible();
    expect(await fixture.db.participant.count({ where: { registrationId } })).toBe(0);
    await page.screenshot({ path: 'test-results/arena-instructions-mobile.png', fullPage: true });
    await page.getByRole('button', { name: /Start my arena/ }).click();
    await expect(page.getByRole('heading', { name: 'Challenges', exact: true })).toBeVisible();
    const participant = await fixture.db.participant.findUniqueOrThrow({ where: { registrationId } });
    const attempt = await fixture.db.participantAttempt.findFirstOrThrow({ where: { participantId: participant.id } });
    expect(participant.displayName).toBe('Fresh Arena Participant'); expect(participant.entryKeyHash).toHaveLength(64);
    await page.reload(); await expect(page.getByRole('heading', { name: 'Challenges', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByLabel('Your name').fill('Fresh Arena Participant'); await page.getByRole('button', { name: /Continue/ }).click();
    await page.getByLabel('Registration ID').fill(registrationId); await page.getByRole('button', { name: /Review instructions/ }).click();
    await page.getByRole('button', { name: /Start my arena/ }).click();
    await expect(page.getByRole('heading', { name: 'Challenges', exact: true })).toBeVisible();
    const restored = await fixture.db.participantAttempt.findFirstOrThrow({ where: { participantId: participant.id } });
    expect(restored.endsAt.getTime()).toBe(attempt.endsAt.getTime());
  } finally { await fixture.db.participant.deleteMany({ where: { registrationId } }); }
});

test('project files stay next to the editor and remain discoverable on smaller screens', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await openChallenge(page, 'Cart checkout totals');
  await expect(page.getByRole('link', { name: 'Back to dashboard', exact: true })).toBeVisible();
  expect((await page.getByRole('link', { name: 'Back to dashboard', exact: true }).innerText()).trim()).toBe('Back to dashboard');
  const mode = page.getByLabel('AI mode', { exact: true });
  await expect(mode).toBeEnabled();
  await expect(mode.locator('option')).toHaveText(['Understand', 'Hint', 'Debug', 'Language & Docs']);
  await mode.selectOption('debug');
  await expect(page.getByRole('button', { name: 'Edge cases', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Edge cases', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edge cases', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(mode).toHaveValue('debug');
  await expect(page.getByRole('button', { name: 'Complexity', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Complexity', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Complexity', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(mode).toBeEnabled();
  await mode.selectOption('explain');
  const explorer = page.getByRole('region', { name: 'File explorer' });
  const toolbar = page.getByRole('toolbar', { name: 'Editor toolbar', exact: true });
  expect((await toolbar.boundingBox())?.height).toBe(40);
  await expect(explorer.getByRole('button', { name: 'New file' })).toHaveCount(0);
  await expect(page.getByText('Run samples checks public tests only. Submit runs all tests and shows your score below.', { exact: true })).toHaveCount(0);
  await expect(explorer.getByRole('heading', { name: 'Project files' })).toBeVisible();
  await expect(explorer.getByLabel('6 files', { exact: true })).toBeVisible();
  await expect(explorer.getByRole('button', { name: 'discounts.js', exact: true })).toBeVisible();
  const filesBox = await explorer.boundingBox();
  const codeBox = await page.getByTestId('editor-panel').boundingBox();
  expect(filesBox && codeBox && filesBox.x + filesBox.width <= codeBox.x + 1).toBeTruthy();
  await explorer.getByRole('button', { name: 'discounts.js', exact: true }).click();
  await expect(editorText(page)).toContainText('applyCoupon');
  await expect(explorer.getByRole('button', { name: 'discounts.js', exact: true })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 8000 });
  await expect.poll(() => page.locator('.monaco-editor .view-lines').first().evaluate(element =>
    new Set(Array.from(element.querySelectorAll('span[class*="mtk"]'), span => getComputedStyle(span).color)).size,
  )).toBeGreaterThan(2);
  await page.screenshot({ path: 'test-results/editor-theme-desktop.png', fullPage: true });

  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole('link', { name: 'Back to dashboard', exact: true })).toBeVisible();
    expect((await page.getByRole('link', { name: 'Back to dashboard', exact: true }).innerText()).trim()).toBe(width < 640 ? 'Dashboard' : 'Back to dashboard');
    await expect(explorer.getByRole('heading', { name: 'Project files' })).toBeVisible();
    expect((await toolbar.boundingBox())?.height).toBe(40);
    await expect(explorer.getByLabel('6 files', { exact: true })).toBeVisible();
    await page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('button', { name: 'Problem', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Problem statement' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('button', { name: 'Editor', exact: true }).click();
    await explorer.getByRole('button', { name: 'cart.js', exact: true }).click();
    await expect(editorText(page)).toContainText('createCart');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 8000 });
  await page.screenshot({ path: 'test-results/editor-theme-mobile.png', fullPage: true });
  await page.getByRole('link', { name: 'Back to dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Challenges', exact: true })).toBeVisible();
});

test('panel dividers resize with mouse and keyboard and survive refresh without losing code', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Broken window sum');
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// adjustable-layout-marker');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 8000 });
  const problem = page.getByRole('separator', { name: 'Resize problem panel', exact: true });
  const original = Number(await problem.getAttribute('aria-valuenow'));
  const drag = async (name: string, dx: number, dy: number) => {
    const handle = page.getByRole('separator', { name, exact: true });
    const box = await handle.boundingBox();
    if (!box) throw Error('Resize divider is not visible.');
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 6 });
    await page.mouse.up();
  };
  await drag('Resize problem panel', 60, 0);
  await expect(problem).toHaveAttribute('aria-valuenow', String(original + 60));
  const ai = page.getByRole('separator', { name: 'Resize AI panel', exact: true });
  const oldAI = Number(await ai.getAttribute('aria-valuenow'));
  await ai.focus(); await page.keyboard.press('ArrowLeft');
  await expect(ai).toHaveAttribute('aria-valuenow', String(oldAI + 10));
  const files = page.getByRole('separator', { name: 'Resize project files', exact: true });
  const oldFiles = Number(await files.getAttribute('aria-valuenow'));
  await files.focus(); await page.keyboard.press('ArrowRight');
  await expect(files).toHaveAttribute('aria-valuenow', String(oldFiles + 10));
  const results = page.getByRole('separator', { name: 'Resize results panel', exact: true });
  const oldResults = Number(await results.getAttribute('aria-valuenow'));
  await drag('Resize results panel', 0, -50);
  await expect(results).toHaveAttribute('aria-valuenow', String(oldResults + 50));
  expect(await page.evaluate(() => document.documentElement.dataset.arenaResizing)).toBeUndefined();
  await page.reload();
  await expect(problem).toHaveAttribute('aria-valuenow', String(original + 60));
  await expect(ai).toHaveAttribute('aria-valuenow', String(oldAI + 10));
  await expect(files).toHaveAttribute('aria-valuenow', String(oldFiles + 10));
  await expect(results).toHaveAttribute('aria-valuenow', String(oldResults + 50));
  await expect(page.locator('.monaco-editor')).toHaveCount(1);
  await editorText(page).click(); await page.keyboard.press('Control+End');
  await expect(editorText(page)).toContainText('adjustable-layout-marker');
  await page.screenshot({ path: 'test-results/adjustable-layout-desktop.png', fullPage: true });
});

test('layout focus, hidden panels, mobile resizing and reset preserve the workspace', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Cart checkout totals');
  await editorText(page).click(); await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// focus-layout-marker');
  const menu = page.getByRole('button', { name: 'Workspace layout', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Workspace layout', exact: true });
  await menu.click();
  await dialog.getByRole('button', { name: 'Focus code', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Problem statement', exact: true })).toBeHidden();
  await expect(page.getByRole('region', { name: 'Workspace results', exact: true })).toBeHidden();
  await expect(page.getByRole('region', { name: 'File explorer', exact: true })).toBeVisible();
  await menu.click();
  await dialog.getByRole('checkbox', { name: 'Project files', exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.getByRole('region', { name: 'File explorer', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Show project files (6)', exact: true }).click();
  await expect(page.getByRole('region', { name: 'File explorer', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Run samples', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Workspace results', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hide results panel', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const files = page.getByRole('separator', { name: 'Resize project files height', exact: true });
  const originalHeight = Number(await files.getAttribute('aria-valuenow'));
  await files.focus(); await page.keyboard.press('ArrowDown');
  await expect(files).toHaveAttribute('aria-valuenow', String(originalHeight + 10));
  await menu.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Reset layout', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Workspace results', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('region', { name: 'Problem statement', exact: true })).toBeVisible();
  await expect(page.getByRole('separator', { name: 'Resize problem panel', exact: true })).toHaveAttribute('aria-valuenow', '288');
  await expect(editorText(page)).toContainText('focus-layout-marker');
});

test('C++ challenge: Monaco loads, edits autosave and survive a reload', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Broken window sum');
  await expect(editorText(page)).toContainText('maxWindowSum');

  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// e2e-marker-123');

  await expect(page.getByRole('tab', { name: /main\.cpp/ }).getByLabel('unsaved changes')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 8000 });

  await page.reload();
  await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 30_000 });
  // Monaco only renders visible lines, so scroll to the end before asserting on the last line.
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await expect(editorText(page)).toContainText('e2e-marker-123');
  await expect(page.getByText('Restored your last saved workspace.')).toHaveCount(0);
});

test('reset file restores starter content', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Broken window sum');
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// to-be-reset');
  await expect(editorText(page)).toContainText('to-be-reset');

  await page.getByRole('button', { name: 'Editor settings', exact: true }).click();
  await page.getByRole('button', { name: 'Reset file' }).click();
  await page.getByRole('button', { name: 'Reset this file' }).click();
  await expect(editorText(page)).not.toContainText('to-be-reset');
  await expect(editorText(page)).toContainText('maxWindowSum');
});

test('Ctrl+S saves immediately', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Broken window sum');
  await editorText(page).click();
  await page.keyboard.type('// x');
  await expect(page.getByRole('status').filter({ hasText: /^Unsaved$/ })).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible({ timeout: 3000 });
});

test('multi-file JS project: switch, rename, delete, read-only and no file creation', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Cart checkout totals');
  const explorer = page.getByRole('region', { name: 'File explorer' });

  await expect(explorer.getByText('discounts.js')).toBeVisible();
  await explorer.getByRole('button', { name: 'discounts.js', exact: true }).click();
  await expect(editorText(page)).toContainText('applyCoupon');
  await explorer.getByRole('button', { name: 'cart.js', exact: true }).click();
  await expect(editorText(page)).toContainText('createCart');
  await expect(page.getByRole('tab', { name: /discounts\.js/ })).toBeVisible();
  await page.getByRole('tab', { name: /discounts\.js/ }).click();
  await expect(editorText(page)).toContainText('applyCoupon');

  // read-only file
  await explorer.getByRole('button', { name: 'package.json', exact: true }).click();
  await expect(page.getByText('Read-only', { exact: true })).toBeVisible();
  await expect(explorer.getByRole('button', { name: 'Delete package.json' })).toHaveCount(0);

  await expect(explorer.getByRole('button', { name: 'New file' })).toHaveCount(0);
  await explorer.getByRole('button', { name: 'format.js', exact: true }).click();
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// helper body');
  await explorer.getByText('format.js').hover();
  await explorer.getByRole('button', { name: 'Rename src/format.js' }).click();
  await explorer.getByLabel('Rename src/format.js').fill('src/cart.js');
  await page.keyboard.press('Enter');
  await expect(explorer.getByRole('alert')).toBeVisible();
  await explorer.getByLabel('Rename src/format.js').fill('../evil.js');
  await page.keyboard.press('Enter');
  await expect(explorer.getByRole('alert')).toBeVisible();
  await explorer.getByLabel('Rename src/format.js').fill('src/utils.js');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: /utils\.js/ })).toBeVisible();
  await expect(editorText(page)).toContainText('helper body');

  // delete
  await explorer.getByText('utils.js').hover();
  await explorer.getByRole('button', { name: 'Delete src/utils.js' }).click();
  await explorer.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('tab', { name: /utils\.js/ })).toHaveCount(0);
});

test('reset project restores supplied deleted files and edited contents', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Cart checkout totals');
  const explorer = page.getByRole('region', { name: 'File explorer' });
  await explorer.getByRole('button', { name: 'format.js', exact: true }).hover();
  await explorer.getByRole('button', { name: 'Delete src/format.js', exact: true }).click();
  await explorer.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(explorer.getByRole('button', { name: 'format.js', exact: true })).toHaveCount(0);

  await explorer.getByRole('button', { name: 'tax.js', exact: true }).click();
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// project-reset-marker');

  await page.getByRole('button', { name: 'Editor settings', exact: true }).click();
  await page.getByRole('button', { name: 'Reset project' }).click();
  await page.getByRole('button', { name: 'Reset all files' }).click();
  await expect(explorer.getByRole('button', { name: 'format.js', exact: true })).toBeVisible();
  await expect(page.getByText('Project reset to the starter files.')).toBeVisible();

  await explorer.getByRole('button', { name: 'tax.js', exact: true }).click();
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await expect(editorText(page)).not.toContainText('project-reset-marker');
  await expect(editorText(page)).toContainText('module.exports');
});

test('run samples reports unavailable when the sandbox is offline; AI reports unavailable honestly', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Top-K words');
  await page.getByRole('button', { name: /Run samples/ }).click();
  await expect(page.getByText(/sandbox worker is offline|execution queue is unavailable/)).toBeVisible();

  await expect(page.getByRole('alert').filter({ hasText: 'AI service is not connected' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();

  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /competition is live|judging is unavailable|judge worker is offline/ })).toBeVisible();
});

test('admin shell is hidden from participants and available to admins', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Administrator access' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/start$/);
  await page.reload();
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByLabel('Admin username').fill(testAdmin.ADMIN_USERNAME);
  await page.getByLabel('Password', { exact: true }).fill(testAdmin.ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Access administration' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Administrator access' })).toBeVisible();
});

test('leaderboard and submissions pages render', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Leaderboard' }).click();
  await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(26);
  await page.getByRole('link', { name: 'Submissions' }).click();
  await expect(page.getByText('You have not submitted anything yet.', { exact: false })).toBeVisible();
  await expect(page.getByText('Sample data.', { exact: false })).toHaveCount(0);
});

test('offline edits recover after switching challenges and persist through a fresh login', async ({ page, browser }) => {
  await login(page);
  await openChallenge(page, 'Cart checkout totals');
  const endpoint = '**/api/v1/workspaces/ch-js-cart';
  await page.route(endpoint, route => route.request().method() === 'PUT' ? route.abort() : route.continue());
  const addText = async (name: string, text: string) => {
    await page.getByRole('button', { name, exact: true }).click();
    await editorText(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(text);
  };
  await addText('cart.js', ' /* cart recovery */');
  await expect(page.getByRole('status').filter({ hasText: /^Offline$/ })).toBeVisible();
  await addText('tax.js', ' /* tax recovery */');
  await page.getByRole('link', { name: 'Back to dashboard' }).click();
  await openChallenge(page, 'Broken window sum');
  await expect(editorText(page)).toContainText('maxWindowSum');
  await page.getByRole('link', { name: 'Back to dashboard' }).click();
  await openChallenge(page, 'Cart checkout totals');
  await expect(page.getByRole('status').filter({ hasText: /^Offline$/ })).toBeVisible();
  await expect(editorText(page)).toContainText('tax recovery');
  await page.getByRole('link', { name: 'Back to dashboard' }).click();
  await openChallenge(page, 'Broken window sum');
  await page.unroute(endpoint);
  const committed = page.waitForResponse(r => r.url().endsWith('/workspaces/ch-js-cart') && r.request().method() === 'PUT' && r.status() === 200);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await committed;
  await expect(editorText(page)).toContainText('maxWindowSum');
  await page.getByRole('link', { name: 'Back to dashboard' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/start$/);

  const fresh = await browser.newContext({ baseURL: 'http://127.0.0.1:4173' });
  try {
    // A fresh authenticated session carries only the owner's credential, never local code recovery.
    const entryKey = await page.evaluate(registration => localStorage.getItem('arena:entry-key:' + registration), fixture.participant.registrationId);
    if (!entryKey) throw Error('The participant recovery key was not retained after sign out.');
    await fresh.addInitScript(({ registration, key }) => localStorage.setItem('arena:entry-key:' + registration, key), { registration: fixture.participant.registrationId, key: entryKey });
    const next = await fresh.newPage();
    await login(next);
    await openChallenge(next, 'Cart checkout totals');
    await expect(editorText(next)).toContainText('tax recovery');
    await next.getByRole('button', { name: 'cart.js', exact: true }).click();
    await editorText(next).click();
    await next.keyboard.press('Control+End');
    await expect(editorText(next)).toContainText('cart recovery');
  } finally { await fresh.close(); }
});

test('a stale tab can download its edits and reopen the winning revision', async ({ page, context }) => {
  await login(page);
  await openChallenge(page, 'Broken window sum');
  const other = await context.newPage();
  await login(other);
  await openChallenge(other, 'Broken window sum');
  for (const [tab, marker] of [[page, 'winning revision'], [other, 'local revision']] as const) {
    await editorText(tab).click();
    await tab.keyboard.press('Control+Home');
    await tab.keyboard.insertText('/* ' + marker + ' */');
    await tab.keyboard.press('Control+s');
    if (tab === page) await expect(tab.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  }
  await expect(other.getByRole('status').filter({ hasText: /^Save failed$/ })).toBeVisible();
  const download = other.waitForEvent('download');
  await other.getByRole('button', { name: 'Download edits and load server copy' }).click();
  expect((await download).suggestedFilename()).toBe('ch-cpp-window-workspace.json');
  await expect(editorText(other)).toContainText('winning revision');
  await expect(editorText(other)).not.toContainText('local revision');
});
