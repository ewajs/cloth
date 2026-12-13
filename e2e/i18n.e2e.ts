import { expect, expectEngineRunning, openSettings, panel, test } from './fixtures';

test.describe('in a Spanish browser', () => {
  test.use({ locale: 'es-AR' });

  test('the UI starts in Spanish (voseo)', async ({ page }) => {
    await page.goto('./');
    await expectEngineRunning(page, 'nedo');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-AR');
    await expect(panel(page)).toContainText('Arrastrá la tela');
    await panel(page).getByRole('button', { name: 'Encaje', exact: true }).click();
    await expect(page).toHaveURL(/fabric=lace/);
    await expect(page).toHaveTitle(/camisón/);
  });

  test('the language setting switches to English and the choice persists', async ({ page }) => {
    await page.goto('./');
    await expectEngineRunning(page, 'nedo');
    await openSettings(page);
    await panel(page).getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await panel(page).getByRole('button', { name: 'Back to the garment' }).click();
    await expect(panel(page).getByRole('button', { name: 'Lace', exact: true })).toBeVisible();
    await page.reload();
    await expectEngineRunning(page, 'nedo');
    await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeVisible();
  });
});

test('an English-first browser that also lists Spanish starts in Spanish', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'languages', { get: () => ['en-US', 'es-AR'] }),
  );
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-AR');
  await expect(panel(page).getByRole('button', { name: 'Satén', exact: true })).toBeVisible();
});
