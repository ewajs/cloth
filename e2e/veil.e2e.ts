import { readCloth, sampleMotion, stretch } from './cloth';
import { expect, expectEngineRunning, panel, test, type Page } from './fixtures';

// Decision gate: Veil, our own XPBD solver, as a third engine (see docs/veil-gate.md). The shared
// physics checks run on it too (physics.e2e.ts); these cover what only it does.

/** Engine ids on the left and the right of a comparison. */
const engines = (page: Page) =>
  page.evaluate(() => [window.cloth?.engineId() ?? null, window.cloth?.partnerEngineId() ?? null]);

test('Veil is in the picker and runs a link that asks for it', async ({ page }) => {
  await page.goto('./?engine=veil&debug');
  await expectEngineRunning(page, 'veil');
  const cloth = await readCloth(page);
  expect(cloth.positions!.every(Number.isFinite)).toBe(true);
});

for (const vs of ['jolt', 'nedo'] as const) {
  test(`?vs=${vs} compares Veil with ${vs}`, async ({ page }) => {
    await page.goto(`./?engine=veil&compare&vs=${vs}&debug`);
    await expectEngineRunning(page, 'veil');
    await expect.poll(() => engines(page), { timeout: 20_000 }).toEqual(['veil', vs]);
    await expect(page.locator('stage-overlay .tag').first()).toHaveText('Veil');
  });
}

test('without ?vs, Veil is compared with NeDO, and NeDO with Jolt', async ({ page }) => {
  await page.goto('./?engine=veil&compare&debug');
  await expect.poll(() => engines(page), { timeout: 20_000 }).toEqual(['veil', 'nedo']);
  await page.goto('./?compare&debug');
  await expect.poll(() => engines(page), { timeout: 20_000 }).toEqual(['nedo', 'jolt']);
});

// The jeans' legs form needs 32 colliders, past Veil's first limit of 16.
test('Veil holds the jeans on the legs form', async ({ page }) => {
  await page.goto('./?engine=veil&garment=jeans&debug');
  await expectEngineRunning(page, 'veil');
  await page.waitForTimeout(5000);
  const cloth = await readCloth(page);
  expect(cloth.colliders.length).toBeGreaterThan(16);
  const heights = cloth.positions!.filter((_, i) => i % 3 === 1);
  expect(Math.max(...heights), 'the waistband (m)').toBeGreaterThan(1.05);
  expect(stretch(cloth.positions!, cloth.rest!, cloth.triangles!).mean).toBeLessThan(1.03);
});

test('the breeze reaches Veil as moving air and sways the slip', async ({ page }) => {
  await page.goto('./?engine=veil&debug');
  await expectEngineRunning(page, 'veil');
  await page.waitForTimeout(6000);
  const still = await sampleMotion(page, 1000);
  const [x0, z0] = still.centers.at(-1)!;
  await panel(page).getByRole('button', { name: 'Breeze', exact: true }).click();
  const windy = await sampleMotion(page, 5000);
  const sway = Math.max(...windy.centers.map(([x, z]) => Math.hypot(x - x0, z - z0)));
  console.log(`veil hanger breeze: centroid moved ${(sway * 100).toFixed(1)} cm`);
  expect(sway).toBeGreaterThan(0.05);
});
