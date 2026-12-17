import { testAdmin } from '../integration/adminCredentials.mjs';
export async function enterParticipant(page, participant) {
  await page.getByLabel('Your name').fill(participant.displayName);
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByLabel('Registration ID').fill(participant.registrationId);
  await page.getByRole('button', { name: /Enter arena/ }).click();
}
export async function enterAdmin(page) {
  await page.getByLabel('Admin username').fill(testAdmin.ADMIN_USERNAME);
  await page.getByLabel('Password', { exact: true }).fill(testAdmin.ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Access administration' }).click();
}
