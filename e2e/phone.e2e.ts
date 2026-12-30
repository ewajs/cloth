import { devices } from '@playwright/test';
import { expect, expectEngineRunning, openSettings, panel, test, type Page } from './fixtures';

// A phone in Chrome: Pixel 7's screen, touch and user agent (not its browser type: the project's
// real Chrome stays, so WebGPU is the same as on desktop).
const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices['Pixel 7'];
test.use({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent });

/** Current cloth positions, once the engine has sent some (`?debug` API). */
async function clothPositions(page: Page): Promise<number[]> {
  await expect
    .poll(() => page.evaluate(() => window.cloth?.positions()?.length ?? 0))
    .toBeGreaterThan(0);
  return page.evaluate(() => window.cloth!.positions()!);
}

/** Drags one finger from (x0, y0) to (x1, y1) with real touch events (Chrome DevTools Protocol). */
async function touchDrag(page: Page, x0: number, y0: number, x1: number, y1: number) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  await touch('touchStart', x0, y0);
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
  }
  await page.waitForTimeout(300);
  await touch('touchEnd', x1, y1);
}

test('the sheet starts folded to one row naming the garment, and opens', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await expect(panel(page)).toHaveAttribute('collapsed', '');
  await expect(panel(page).locator('.subtitle')).toHaveText('Slip · Satin', { useInnerText: true });
  await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeHidden();
  await panel(page).getByRole('button', { name: 'Show controls' }).tap();
  await panel(page).getByRole('button', { name: 'Babydoll', exact: true }).tap();
  await expect(page).toHaveURL(/style=babydoll/);
  await panel(page).getByRole('button', { name: 'Hide controls' }).tap();
  await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeHidden();
});

test('tapping the sheet header opens it too', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await panel(page).locator('h1').tap();
  await expect(panel(page).getByRole('button', { name: 'Satin', exact: true })).toBeVisible();
});

test('one finger on the cloth pulls it', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  await page.waitForTimeout(2500); // let it settle
  const before = await clothPositions(page);
  const { width, height } = page.viewportSize()!;
  // The skirt hangs in the middle of the screen, a bit below the center.
  await touchDrag(page, width / 2, height * 0.6, width / 2 + 120, height * 0.5);
  const after = await clothPositions(page);
  let moved = 0;
  for (let i = 0; i < before.length; i += 3) {
    moved = Math.max(
      moved,
      Math.hypot(after[i] - before[i], after[i + 1] - before[i + 1], after[i + 2] - before[i + 2]),
    );
  }
  expect(moved).toBeGreaterThan(0.05);
  await expectEngineRunning(page, 'veil');
});

test('comparing folds the sheet, so both garments show, and keeps the right one at hand', async ({
  page,
}) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  await openSettings(page);
  const button = (name: string) => panel(page).getByRole('button', { name, exact: true });
  await button('Compare fabrics').tap();
  await expect(panel(page)).toHaveAttribute('collapsed', '');
  const tags = page.locator('stage-overlay .tag');
  await expect(tags).toHaveText(['Satin', 'Denim']);

  // The right fabric changes from the folded sheet, which stays folded, and low on the screen.
  const bar = panel(page).locator('.compare-bar');
  await bar.getByRole('button', { name: 'Chiffon', exact: true }).tap();
  await expect(tags).toHaveText(['Satin', 'Chiffon']);
  await expect(page).toHaveURL(/fabric=satin&compare=chiffon/);
  await expect(panel(page)).toHaveAttribute('collapsed', '');
  const sheet = (await panel(page).boundingBox())!;
  expect(sheet.y).toBeGreaterThan(page.viewportSize()!.height * 0.75);

  await button('Stop comparing').tap();
  await expect(tags).toHaveCount(0);
  await expect(button('Stop comparing')).toHaveCount(0);
  await expect(page).not.toHaveURL(/compare/);
});

test('the wind stays at hand over the folded sheet', async ({ page }) => {
  await page.goto('./?breeze&debug');
  await expectEngineRunning(page, 'veil');
  await expect(panel(page)).toHaveAttribute('collapsed', '');
  const dial = panel(page).getByRole('slider', { name: 'Wind direction' });
  const box = (await dial.boundingBox())!;
  await page.touchscreen.tap(box.x + 4, box.y + box.height / 2);
  await expect(dial).toHaveAttribute('aria-valuetext', 'To the left');
  await expect(page).toHaveURL(/wind=180/);
});
