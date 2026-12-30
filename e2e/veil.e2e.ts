import { readCloth, sampleMotion, stretch } from './cloth';
import { expect, expectEngineRunning, panel, test } from './fixtures';

// What only Veil does. The shared physics checks run on it too (physics.e2e.ts), and as the
// default engine it is in most other specs.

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
