import { expect, expectEngineRunning, openSettings, panel, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('Chrome gets a WebGPU adapter (strict: no adapter fails this project)', async ({ page }) => {
  const adapter = await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));
  expect(adapter).toBe(true);
});

test('starts on Veil and switches live to NeDO, Jolt and back', async ({ page }) => {
  await expectEngineRunning(page, 'veil');
  await openSettings(page);
  // The settings list the engines best first.
  await expect(panel(page).getByRole('radio')).toHaveCount(3);
  const names = await panel(page).locator('engine-picker .name').allTextContents();
  expect(names).toEqual(['Veil', 'NeDO', 'Jolt']);
  await panel(page).getByRole('radio', { name: /NeDO/ }).check();
  await expectEngineRunning(page, 'nedo');
  await panel(page).getByRole('radio', { name: /Jolt/ }).check();
  await expectEngineRunning(page, 'jolt');
  await panel(page).getByRole('radio', { name: /Veil/ }).check();
  await expectEngineRunning(page, 'veil');
});

test('the credits dialog opens and closes', async ({ page }) => {
  await panel(page).getByRole('button', { name: 'Credits and licenses' }).click();
  const dialog = panel(page).getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('non-commercial');
  await expect(dialog.getByRole('link', { name: 'Veil' })).toHaveAttribute(
    'href',
    'https://github.com/ewajs/veil',
  );
  await expect(dialog).toContainText('Veil: code MIT');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});
