import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, id = 'VAI-1001') {
  await page.goto('/login');
  await page.getByLabel('Registration ID').fill(id);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Challenges' })).toBeVisible();
}

async function openChallenge(page: Page, title: string) {
  await page.getByRole('row', { name: new RegExp(title) }).getByRole('link', { name: 'Open' }).click();
  await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 30_000 });
}

const editorText = (page: Page) => page.locator('.monaco-editor .view-lines').first();

test('rejects unknown registration ids and accepts a valid one', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Registration ID').fill('NOPE-9999');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('not registered');
  await login(page);
  await expect(page.getByText('Broken window sum')).toBeVisible();
  await expect(page.getByText('Top-K words')).toBeVisible();
  await expect(page.getByText('Cart checkout totals')).toBeVisible();
});

test('protected routes redirect to login', async ({ page }) => {
  await page.goto('/challenges/ch-cpp-window');
  await expect(page).toHaveURL(/\/login$/);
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
  await expect(page.getByText('Restored your last saved workspace.')).toBeVisible();
});

test('reset file restores starter content', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Broken window sum');
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// to-be-reset');
  await expect(editorText(page)).toContainText('to-be-reset');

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

test('multi-file JS project: switch files, create, rename, delete, read-only', async ({ page }) => {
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

  // create
  await explorer.getByRole('button', { name: 'New file' }).click();
  await explorer.getByLabel('New file path').fill('src/helpers.js');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: /helpers\.js/ })).toBeVisible();

  // invalid + duplicate create
  await explorer.getByRole('button', { name: 'New file' }).click();
  await explorer.getByLabel('New file path').fill('../evil.js');
  await page.keyboard.press('Enter');
  await expect(explorer.getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');

  // type into new file, rename it, content is preserved
  await page.getByRole('tab', { name: /helpers\.js/ }).click();
  await editorText(page).click();
  await page.keyboard.type('// helper body');
  await explorer.getByText('helpers.js').hover();
  await explorer.getByRole('button', { name: 'Rename src/helpers.js' }).click();
  await explorer.getByLabel('Rename src/helpers.js').fill('src/utils.js');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: /utils\.js/ })).toBeVisible();
  await expect(editorText(page)).toContainText('helper body');

  // delete
  await explorer.getByText('utils.js').hover();
  await explorer.getByRole('button', { name: 'Delete src/utils.js' }).click();
  await explorer.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('tab', { name: /utils\.js/ })).toHaveCount(0);
});

test('reset project removes created files and restores edited ones', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Cart checkout totals');
  const explorer = page.getByRole('region', { name: 'File explorer' });
  await explorer.getByRole('button', { name: 'New file' }).click();
  await explorer.getByLabel('New file path').fill('scratch.js');
  await page.keyboard.press('Enter');
  await expect(explorer.getByRole('button', { name: 'scratch.js', exact: true })).toBeVisible();

  await explorer.getByRole('button', { name: 'tax.js', exact: true }).click();
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// project-reset-marker');

  await page.getByRole('button', { name: 'Reset project' }).click();
  await page.getByRole('button', { name: 'Reset all files' }).click();
  await expect(explorer.getByRole('button', { name: 'scratch.js', exact: true })).toHaveCount(0);
  await expect(page.getByText('Project reset to the starter files.')).toBeVisible();

  await explorer.getByRole('button', { name: 'tax.js', exact: true }).click();
  await editorText(page).click();
  await page.keyboard.press('Control+End');
  await expect(editorText(page)).not.toContainText('project-reset-marker');
  await expect(editorText(page)).toContainText('module.exports');
});

test('run samples shows a clearly labelled mock result; AI reports unavailable honestly', async ({ page }) => {
  await login(page);
  await openChallenge(page, 'Top-K words');
  await page.getByRole('button', { name: /Run samples/ }).click();
  await expect(page.getByText('Mock result. The judge is not connected')).toBeVisible();
  await expect(page.getByText('2/3 passed')).toBeVisible();

  await page.getByLabel('Message to the AI assistant').fill('why does tokenize fail?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'AI service is not connected' })).toBeVisible();

  await page.getByRole('button', { name: 'Submit' }).click();
  await page.getByRole('button', { name: 'Submit solution' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'judge is not connected' })).toBeVisible();
});

test('admin shell is hidden from participants and available to admins', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await login(page, 'ADMIN-001');
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible();
});

test('leaderboard and submissions pages render', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Leaderboard' }).click();
  await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(11);
  await page.getByRole('link', { name: 'Submissions' }).click();
  await page.getByRole('link', { name: /Broken window sum/ }).click();
  await expect(page.getByText('hidden', { exact: true })).toHaveCount(7);
  await expect(page.getByText('Sample data. This build is not connected')).toBeVisible();
});
