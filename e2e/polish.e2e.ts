import { card, expect, expectEngineRunning, openMenu, test, topBar } from './fixtures';

test('a slow engine load shows a loading pill until it is ready', async ({ page }) => {
  await page.route('**/VeilEngine-*.js', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto('./');
  const pill = page.locator('stage-overlay').getByRole('status');
  await expect(pill).toHaveText('Loading Veil…');
  await expectEngineRunning(page, 'veil');
  await expect(pill).toBeHidden();
});

test('the drag hint shows once, leaves at the first touch, and stays away', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  const hint = page.locator('stage-overlay').getByRole('note');
  await expect(hint).toHaveText('Drag the garment to pull it');
  await page.mouse.click(200, 300);
  await expect(hint).toBeHidden();
  await page.reload();
  await expectEngineRunning(page, 'veil');
  await page.waitForTimeout(2000);
  await expect(hint).toBeHidden();
});

test('"What am I looking at?" explains the demo', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await openMenu(page);
  await card(page, 'menu').getByRole('button', { name: 'What am I looking at?' }).click();
  const dialog = topBar(page).locator('about-dialog').getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Three engines, one garment');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
