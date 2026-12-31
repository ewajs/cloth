import {
  card,
  closeCards,
  expect,
  expectEngineRunning,
  openMenu,
  openTab,
  panel,
  test,
} from './fixtures';

test.describe('in a Spanish browser', () => {
  test.use({ locale: 'es-AR' });

  test('the UI starts in Spanish (voseo)', async ({ page }) => {
    await page.goto('./');
    await expectEngineRunning(page, 'veil');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-AR');
    await expect(panel(page).getByRole('heading')).toHaveText('Camisón slip');
    await expect(panel(page).locator('.subtitle')).toHaveText(/^Satén, .+, talle S$/);
    await openMenu(page);
    await expect(card(page, 'menu')).toContainText('Arrastrá la tela');
    await closeCards(page);
    await panel(page).getByRole('tab', { name: 'Tela', exact: true }).click();
    await panel(page).getByRole('button', { name: 'Encaje', exact: true }).click();
    await expect(page).toHaveURL(/fabric=lace/);
    await expect(page).toHaveTitle(/prendas/);
  });

  test('the language setting switches to English and the choice persists', async ({ page }) => {
    await page.goto('./');
    await expectEngineRunning(page, 'veil');
    await openMenu(page);
    await card(page, 'menu').getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await closeCards(page);
    await openTab(page, 'Fabric');
    await expect(panel(page).getByRole('button', { name: 'Lace', exact: true })).toBeVisible();
    await page.reload();
    await expectEngineRunning(page, 'veil');
    await openTab(page, 'Fabric');
    await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeVisible();
  });
});

test('an English-first browser that also lists Spanish starts in Spanish', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'languages', { get: () => ['en-US', 'es-AR'] }),
  );
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-AR');
  await panel(page).getByRole('tab', { name: 'Tela', exact: true }).click();
  await expect(panel(page).getByRole('button', { name: 'Satén', exact: true })).toBeVisible();
});
