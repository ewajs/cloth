import { sampleMotion } from './cloth';
import { expect, expectEngineRunning, test, type Page } from './fixtures';

/** The engine waits while the garment drops, so its first positions mean that it has landed. */
async function landed(page: Page, engine: string): Promise<void> {
  await expectEngineRunning(page, engine);
  await expect.poll(() => page.evaluate(() => window.cloth?.positions() ?? null)).not.toBeNull();
}

/** How far the cloth's middle strays from where it is now over the next `ms`, meters. */
async function sway(page: Page, ms: number): Promise<number> {
  const { centers } = await sampleMotion(page, ms);
  const [x0, z0] = centers[0];
  return Math.max(...centers.map(([x, z]) => Math.hypot(x - x0, z - z0)));
}

for (const engine of ['veil', 'nedo', 'jolt']) {
  test(`${engine}: the garment drops in, catches a gust and comes to rest`, async ({ page }) => {
    await page.goto(`./?debug&opening&engine=${engine}`);
    await landed(page, engine);
    await page.waitForTimeout(1200);
    const gust = await sway(page, 4000);
    await page.waitForTimeout(4000);
    const after = await sway(page, 2000);
    console.log(
      `${engine}: gust ${(gust * 100).toFixed(1)} cm, after ${(after * 100).toFixed(1)} cm`,
    );
    expect(gust, 'how far the gust moves the cloth (m)').toBeGreaterThan(0.01);
    expect(after, 'how far it still moves afterwards (m)').toBeLessThan(gust / 2);
  });
}

test('a press before the gust calls it off', async ({ page }) => {
  await page.goto('./?debug&opening');
  await landed(page, 'veil');
  await page.mouse.click(200, 300); // beside the garment
  await page.waitForTimeout(1200);
  expect(await sway(page, 4000)).toBeLessThan(0.01);
});

test('the drag hint waits for the gust to pass', async ({ page }) => {
  await page.goto('./?debug&opening');
  await landed(page, 'veil');
  const hint = page.locator('stage-overlay').getByRole('note');
  await page.waitForTimeout(2500); // the gust is blowing
  await expect(hint).toBeHidden();
  await expect(hint).toBeVisible({ timeout: 5000 });
});

test('a shared link opens its own setup, dropping in, and keeps its address', async ({ page }) => {
  await page.goto('./?debug&opening&garment=skirt&fabric=cotton&breeze=1.2&wind=180');
  await landed(page, 'veil');
  const state = await page.evaluate(() => window.cloth!.state());
  expect(state).toMatchObject({ garment: 'skirt', fabric: 'cotton', breeze: true });
  await expect(page).toHaveURL(/garment=skirt&fabric=cotton&breeze=1\.2&wind=180/);
  // The gust passes; the breeze the link asked for keeps blowing.
  await page.waitForTimeout(6000);
  expect(await sway(page, 5000)).toBeGreaterThan(0.005);
});

test('with reduced motion the garment is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?debug&opening');
  await landed(page, 'veil');
  await page.waitForTimeout(1200);
  expect(await sway(page, 4000)).toBeLessThan(0.01);
});
