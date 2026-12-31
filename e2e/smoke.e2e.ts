import { card, expect, expectEngineRunning, openMenu, test, topBar } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('Chrome gets a WebGPU adapter (strict: no adapter fails this project)', async ({ page }) => {
  const adapter = await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));
  expect(adapter).toBe(true);
});

test('starts on Veil and switches live to NeDO, Jolt and back', async ({ page }) => {
  await expectEngineRunning(page, 'veil');
  await openMenu(page);
  // The menu lists the engines best first.
  await expect(card(page, 'menu').getByRole('radio')).toHaveCount(3);
  const names = await card(page, 'menu').locator('engine-picker .name').allTextContents();
  expect(names).toEqual(['Veil', 'NeDO', 'Jolt']);
  await card(page, 'menu').getByRole('radio', { name: /NeDO/ }).check();
  await expectEngineRunning(page, 'nedo');
  await card(page, 'menu').getByRole('radio', { name: /Jolt/ }).check();
  await expectEngineRunning(page, 'jolt');
  await card(page, 'menu').getByRole('radio', { name: /Veil/ }).check();
  await expectEngineRunning(page, 'veil');
});

test('the credits dialog opens and closes', async ({ page }) => {
  await openMenu(page);
  await card(page, 'menu').getByRole('button', { name: 'Credits and licenses' }).click();
  const dialog = topBar(page).getByRole('dialog');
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
