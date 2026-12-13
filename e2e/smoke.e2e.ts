import { expect, expectEngineRunning, openSettings, panel, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('Chrome gets a WebGPU adapter (strict: no adapter fails this project)', async ({ page }) => {
  const adapter = await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));
  expect(adapter).toBe(true);
});

test('starts on NeDO and switches live to Jolt and back', async ({ page }) => {
  await expectEngineRunning(page, 'nedo');
  await openSettings(page);
  await panel(page).getByRole('radio', { name: /Jolt/ }).check();
  await expectEngineRunning(page, 'jolt');
  await panel(page).getByRole('radio', { name: /NeDO/ }).check();
  await expectEngineRunning(page, 'nedo');
});

test('the credits dialog opens and closes', async ({ page }) => {
  await panel(page).getByRole('button', { name: 'Credits and licenses' }).click();
  const dialog = panel(page).getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('non-commercial');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});
