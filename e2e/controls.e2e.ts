import { expect, expectEngineRunning, panel, test, type Page } from './fixtures';

/** Clicks every option the panel offers in one engine; any console error fails the test. */
async function exerciseControls(page: Page, engineId: string): Promise<void> {
  await expectEngineRunning(page, engineId);
  const button = (name: string) => panel(page).getByRole('button', { name, exact: true });
  for (const style of ['Long V', 'Babydoll', 'Slip']) await button(style).click();
  for (const fabric of ['Modal', 'Cotton', 'Lace', 'Satin']) await button(fabric).click();
  for (const color of ['Blush', 'Champagne', 'Sage', 'Midnight', 'Ivory']) {
    await button(color).click();
    await expect(button(color)).toHaveAttribute('aria-pressed', 'true');
  }
  await button('Dress form').click();
  await expectEngineRunning(page, engineId);
  await button('Spin').click();
  await expect(button('Stop spin')).toBeVisible();
  await button('Stop spin').click();
  await button('Reset cloth').click();
  await button('Hanger').click();
  await expectEngineRunning(page, engineId);
}

test('every control works on NeDO', async ({ page }) => {
  await page.goto('./');
  await exerciseControls(page, 'nedo');
});

test('every control works on Jolt', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  await panel(page).getByRole('radio', { name: /Jolt/ }).check();
  await exerciseControls(page, 'jolt');
});

test('dragging the cloth and orbiting around it raise no errors', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'nedo');
  // The slip hangs in the middle of the view; its skirt is below the center.
  await page.mouse.move(700, 600);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) await page.mouse.move(700 + i * 12, 600 - i * 4);
  await page.mouse.up();
  await page.mouse.move(250, 450);
  await page.mouse.down();
  await page.mouse.move(450, 450, { steps: 10 });
  await page.mouse.up();
  await expectEngineRunning(page, 'nedo');
});
