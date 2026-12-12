import { expect, expectEngineRunning, panel, test } from './fixtures';

test('a slow engine load shows a loading pill until it is ready', async ({ page }) => {
  await page.route('**/*.nedw', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto('./');
  const pill = page.locator('stage-overlay').getByRole('status');
  await expect(pill).toHaveText('Loading NeDO…');
  await expectEngineRunning(page, 'nedo');
  await expect(pill).toBeHidden();
});

test('the drag hint shows once, leaves at the first touch, and stays away', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  const hint = page.locator('stage-overlay').getByRole('note');
  await expect(hint).toHaveText('Drag the nightgown to pull it');
  await page.mouse.click(200, 300);
  await expect(hint).toBeHidden();
  await page.reload();
  await expectEngineRunning(page, 'nedo');
  await page.waitForTimeout(2000);
  await expect(hint).toBeHidden();
});

test('"What am I looking at?" explains the demo', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  await panel(page).getByRole('button', { name: 'What am I looking at?' }).click();
  const dialog = panel(page).locator('about-dialog').getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Two engines, one garment');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
