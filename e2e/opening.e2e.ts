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

test('with reduced motion the garment is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./?debug&opening');
  await landed(page, 'veil');
  await page.waitForTimeout(1200);
  expect(await sway(page, 4000)).toBeLessThan(0.01);
});
