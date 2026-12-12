import { expect, expectEngineRunning, panel, test } from './fixtures';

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

  test('the language button switches to English and the choice persists', async ({ page }) => {
    await page.goto('./');
    await expectEngineRunning(page, 'nedo');
    await panel(page)
      .getByRole('button', { name: /^Idioma/ })
      .click();
    await expect(panel(page).getByRole('button', { name: 'Lace', exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.reload();
    await expectEngineRunning(page, 'nedo');
    await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeVisible();
  });
});
