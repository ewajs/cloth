import { devices, type Frame } from '@playwright/test';
import { card, expect, expectEngineRunning, openShare, test, type Page } from './fixtures';

/** Opens a tall page holding the embed view in an iframe, and waits for its cloth to settle. */
async function openHost(page: Page, query: string): Promise<Frame> {
  await page.route('**/host.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta name="viewport" content="width=device-width">
        <link rel="icon" href="data:,">
        <body style="margin:0"><div style="height:120px">A page</div>
        <iframe src="./?embed&debug&${query}" title="A garment"
          style="display:block;width:100%;height:560px;border:0"></iframe>
        <div style="height:2000px">More of the page</div></body>`,
    }),
  );
  await page.goto('./host.html');
  const frame = page.frames().find((f) => f !== page.mainFrame())!;
  await expect
    .poll(() => frame.evaluate(() => window.cloth?.positions()?.length ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  return frame;
}

const scrolled = (page: Page) => page.evaluate(() => window.scrollY);
const cloth = (frame: Frame) => frame.evaluate(() => window.cloth!.positions()!);

/** The farthest any point of the cloth went between two readings, meters. */
function farthest(a: number[], b: number[]): number {
  let most = 0;
  for (let i = 0; i < a.length; i += 3)
    most = Math.max(most, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]));
  return most;
}

test('shows only the garment, in the setup its link names', async ({ page }) => {
  const frame = await openHost(page, 'garment=skirt&fabric=cotton');
  await expect(frame.locator('canvas#stage')).toBeVisible();
  await expect(frame.locator('cloth-panel')).toBeHidden();
  await expect(frame.locator('top-bar')).toBeHidden();
  await expect(frame.locator('#status')).toBeEmpty();
  await expect(frame.locator('stage-overlay .pill')).toHaveCount(0);
  const state = await frame.evaluate(() => window.cloth!.state());
  expect(state).toMatchObject({ garment: 'skirt', fabric: 'cotton' });
  expect(frame.url()).toMatch(/\?embed&debug&garment=skirt&fabric=cotton$/);

  // The wheel over the garment scrolls the page.
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => scrolled(page)).toBeGreaterThan(100);
});

test('Embed copies an iframe of this look that shows the garment on another page', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // Comparing engines and the fit map are left out of an embed, and so is the engine.
  await page.goto('./?engine=jolt&garment=skirt&fabric=cotton&print=gingham&color=sage&breeze');
  await expectEngineRunning(page, 'jolt');
  await openShare(page);
  const share = card(page, 'share');
  await share.getByRole('button', { name: 'Copy embed code' }).click();
  await expect(share.getByRole('button', { name: 'Embed code copied' })).toBeVisible();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  const src = `${new URL('./', page.url()).href}?garment=skirt&fabric=cotton&print=gingham&color=sage&breeze&embed`;
  expect(code).toBe(
    [
      '<iframe',
      `  src="${src.replaceAll('&', '&amp;')}"`,
      '  title="A garment you can move, in 3D"',
      '  style="width: 100%; height: 560px; border: 0"',
      '  loading="lazy"',
      '></iframe>',
    ].join('\n'),
  );
  await expect(share.getByRole('button', { name: 'Copy embed code' })).toBeVisible();

  // The code as pasted on someone's page (with the debug switch, for this test to read the cloth).
  const pasted = code.replace('&amp;embed"', '&amp;embed&amp;debug"');
  expect(pasted).not.toBe(code);
  await page.route('**/pasted.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><link rel="icon" href="data:,"><body><h1>My shop</h1>${pasted}</body>`,
    }),
  );
  await page.goto('./pasted.html');
  const frame = page.frames().find((f) => f !== page.mainFrame())!;
  await expect
    .poll(() => frame.evaluate(() => window.cloth?.positions()?.length ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(0);
  expect(frame.url()).toBe(`${src}&debug`);
  await expect(frame.locator('canvas#stage')).toBeVisible();
  await expect(frame.locator('cloth-panel')).toBeHidden();
  await expect(frame.locator('top-bar')).toBeHidden();
  expect(await frame.evaluate(() => window.cloth!.state())).toMatchObject({
    garment: 'skirt',
    fabric: 'cotton',
    print: 'gingham',
    breeze: true,
    engine: null,
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-report/embed-pasted.png' });
});

test('an embed running NeDO says its weights are non-commercial; one on Veil says nothing', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const nedo = await openHost(page, 'engine=nedo&garment=skirt');
  expect((await nedo.evaluate(() => window.cloth!.state())).engine).toBe('nedo');
  const note = nedo.locator('stage-overlay .note');
  await expect(note).toHaveText('NeDO · Pretrained weights for non-commercial research use only.');
  // It is in a corner and takes no pointer: the cloth under it can still be pulled.
  expect(await note.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  await page.screenshot({ path: 'test-report/embed-nedo-note.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-report/embed-nedo-note-dark.png' });
  await page.emulateMedia({ colorScheme: 'light' });

  await page.unroute('**/host.html');
  const veil = await openHost(page, 'garment=skirt');
  await expect(veil.locator('canvas#stage')).toBeVisible();
  await expect(veil.locator('stage-overlay .note')).toHaveCount(0);
});

test.describe('on a phone', () => {
  const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices['Pixel 7'];
  test.use({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent });

  /** Moves one finger up by `by` pixels from (x, y), with real touch events. */
  async function swipeUp(page: Page, x: number, y: number, by: number) {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y: at }],
      });
    await touch('touchStart', y);
    for (let i = 1; i <= 12; i++) await touch('touchMove', y - (by * i) / 12);
    await page.waitForTimeout(200);
    await touch('touchEnd', y - by);
  }

  test('a finger beside the cloth scrolls the page; on the cloth it pulls', async ({ page }) => {
    const frame = await openHost(page, 'fabric=satin');
    const width = page.viewportSize()!.width;
    // On the skirt of the slip, a little below the middle of the frame.
    const before = await cloth(frame);
    await swipeUp(page, width / 2, 120 + 340, 150);
    expect(farthest(before, await cloth(frame)), 'pulled (m)').toBeGreaterThan(0.05);
    expect(await scrolled(page), 'the page stays put').toBe(0);
    await page.reload();
    await page.waitForTimeout(4000);
    // The empty backdrop at the left edge.
    await swipeUp(page, 20, 120 + 340, 150);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(80);
  });
});
