import { devices } from '@playwright/test';
import { expect, expectEngineRunning, openTab, panel, test, type Page } from './fixtures';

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

test('the sheet starts folded to its title, and opens', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await expect(panel(page)).toHaveAttribute('collapsed', '');
  await expect(panel(page).getByRole('heading')).toBeInViewport({ ratio: 1 });
  await expect(panel(page).getByRole('tab', { name: 'Garment' })).toBeHidden();
  await expect(panel(page).getByRole('button', { name: 'Babydoll', exact: true })).toBeHidden();
  await panel(page).getByRole('button', { name: 'Show controls' }).tap();
  await panel(page).getByRole('button', { name: 'Babydoll', exact: true }).tap();
  await expect(page).toHaveURL(/style=babydoll/);
  await panel(page).getByRole('button', { name: 'Hide controls' }).tap();
  await expect(panel(page).getByRole('button', { name: 'Babydoll', exact: true })).toBeHidden();
});

test('tapping the sheet header opens it too', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  await panel(page).getByRole('heading').tap();
  await expect(panel(page).getByRole('button', { name: 'Babydoll', exact: true })).toBeVisible();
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
  await panel(page).getByRole('button', { name: 'Show controls' }).tap();
  await openTab(page, 'Fabric');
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

test('a swipe on the handle opens the sheet and folds it', async ({ page }) => {
  await page.goto('./');
  await expectEngineRunning(page, 'veil');
  const handle = async () => {
    const box = (await panel(page)
      .getByRole('button', { name: /controls$/ })
      .boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const [x, y] = await handle();
  await touchDrag(page, x, y, x, y - 120);
  await expect(panel(page)).not.toHaveAttribute('collapsed');
  await page.waitForTimeout(700); // the sheet's own slide
  const [x1, y1] = await handle();
  expect(y1).toBeLessThan(y - 100);
  await touchDrag(page, x1, y1, x1, y1 + 120);
  await expect(panel(page)).toHaveAttribute('collapsed', '');
});

test('folded, the sheet shows no wind controls', async ({ page }) => {
  await page.goto('./?breeze');
  await expectEngineRunning(page, 'veil');
  await expect(panel(page)).toHaveAttribute('collapsed', '');
  await expect(panel(page).getByRole('button', { name: 'Light', exact: true })).toBeHidden();
  const sheet = (await panel(page).boundingBox())!;
  expect(sheet.height).toBeLessThan(100);
});

test("the color row's label stays clear of the first swatch", async ({ page }) => {
  await page.goto('./?engine=jolt');
  await expectEngineRunning(page, 'jolt');
  await panel(page).getByRole('button', { name: 'Show controls' }).tap();
  await openTab(page, 'Color');
  const ivory = panel(page).getByRole('button', { name: 'Ivory', exact: true });
  await expect(ivory).toBeInViewport({ ratio: 1 });
  // The text itself: its box is as wide as the column, filled or not.
  const gap = await ivory.evaluate((swatch) => {
    const text = document.createRange();
    text.selectNodeContents((swatch.getRootNode() as ShadowRoot).querySelector('.label')!);
    return swatch.getBoundingClientRect().left - text.getBoundingClientRect().right;
  });
  // The ring around the picked swatch takes 4.5 px of it.
  expect(gap, 'from the label to the swatch (px)').toBeGreaterThan(8);
});

test('a row is one line that swipes, with the picked option in view', async ({ page }) => {
  await page.goto('./?style=tank');
  await expectEngineRunning(page, 'veil');
  await panel(page).getByRole('button', { name: 'Show controls' }).tap();
  const style = panel(page).getByRole('group', { name: 'Style', exact: true });
  const chip = (name: string) => style.getByRole('button', { name, exact: true });
  await expect(chip('Tank')).toBeInViewport({ ratio: 1 });
  await expect(chip('Slip')).not.toBeInViewport({ ratio: 1 });
  // Both at once, as the sheet may still be sliding up.
  const tops = await style.evaluate((el) =>
    [...(el.shadowRoot ?? el).querySelectorAll('button')].map((b) => b.getBoundingClientRect().top),
  );
  expect(tops.length).toBeGreaterThan(2);
  expect(new Set(tops).size, 'every style on one line').toBe(1);
  // The end that hides more fades out.
  await expect(style).toHaveAttribute('data-more-before');
  await expect(style).not.toHaveAttribute('data-more-after');
  await style.evaluate((el) => el.scrollTo({ left: 0 }));
  await expect(style).not.toHaveAttribute('data-more-before');
  await expect(style).toHaveAttribute('data-more-after');
});

test('the garment is framed above the open sheet, and the tabs stay put', async ({ page }) => {
  await page.goto('./?style=maxi&display=form&debug');
  await expectEngineRunning(page, 'veil');
  await page.waitForTimeout(2500); // let it settle
  await panel(page).getByRole('button', { name: 'Show controls' }).tap();
  await page.waitForTimeout(900); // the sheet and the garment move together
  const sheet = (await panel(page).boundingBox())!;
  const distance = await page.evaluate(() => window.cloth!.cameraDistance());
  // The cloth is where it is drawn: a finger on the skirt, above the sheet, still pulls it.
  const before = await clothPositions(page);
  const { width } = page.viewportSize()!;
  await touchDrag(page, width / 2, sheet.y - 90, width / 2 + 100, sheet.y - 130);
  const after = await clothPositions(page);
  let moved = 0;
  for (let i = 0; i < before.length; i++) moved = Math.max(moved, Math.abs(after[i] - before[i]));
  expect(moved).toBeGreaterThan(0.05);
  expect(await page.evaluate(() => window.cloth!.cameraDistance())).toBeCloseTo(distance, 1);
  // Every tab leaves the sheet as tall as it was.
  for (const tab of ['Fabric', 'Color', 'Size', 'Motion', 'Garment'] as const) {
    await openTab(page, tab);
    expect((await panel(page).boundingBox())!.y).toBeCloseTo(sheet.y, 0);
  }
});
