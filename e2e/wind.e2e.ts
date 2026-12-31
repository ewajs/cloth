import { crossingEdges } from '../test/selfIntersection';
import { maxPenetration, readCloth, stretch } from './cloth';
import { expect, expectEngineRunning, openTab, panel, test, type Page } from './fixtures';

/** An option of the Motion tab. */
const option = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true });

/** How far the cloth's middle sits along +X from its rest shape, m: which way it leans. */
const leanX = (page: Page) =>
  page.evaluate(() => {
    const now = window.cloth!.positions()!;
    const rest = window.cloth!.restPositions()!;
    let sum = 0;
    for (let i = 0; i < now.length; i += 3) sum += now[i] - rest[i];
    return sum / (now.length / 3);
  });

test('the wind blows light or strong, from a side, and the link says so', async ({ page }) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  await openTab(page, 'Motion');
  await expect(option(page, 'Off')).toHaveAttribute('aria-pressed', 'true');
  await expect(option(page, 'Left')).toHaveCount(0);

  await option(page, 'Light').click();
  await expect(page).toHaveURL(/[?&]breeze(&|$)/);
  await expect(option(page, 'Left')).toHaveAttribute('aria-pressed', 'true');
  await option(page, 'Strong').click();
  await expect(page).toHaveURL(/breeze=1\.5(&|$)/);
  await option(page, 'Right').click();
  await expect(option(page, 'Right')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/breeze=1\.5&wind=180/);

  // Off, the link is back to calm; on again, the wind comes from where it did.
  await option(page, 'Off').click();
  await expect(page).not.toHaveURL(/breeze|wind/);
  await option(page, 'Light').click();
  await expect(page).toHaveURL(/breeze&wind=180/);
});

test('a link with any other wind keeps it, shown as the nearest options', async ({ page }) => {
  await page.goto('./?breeze=0.6&wind=250&debug');
  await expectEngineRunning(page, 'veil');
  await expect(page).toHaveURL(/breeze=0\.6&wind=250/);
  expect(await page.evaluate(() => window.cloth!.state().wind)).toEqual({
    strength: 0.6,
    heading: 250,
  });
  await openTab(page, 'Motion');
  await expect(option(page, 'Light')).toHaveAttribute('aria-pressed', 'true');
  await expect(option(page, 'Back')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/breeze=0\.6&wind=250/);
});

/** Edges allowed through the cloth itself beyond those in its cut, as in physics.e2e.ts. */
const MAX_CROSSINGS = 250;
/** Longest an edge may get, over its length at rest, as in physics.e2e.ts. */
const MAX_EDGE_STRETCH = 2;

for (const engine of ['veil', 'nedo', 'jolt']) {
  test(`${engine}: a link blows the wind it names, both ways, at the top strength`, async ({
    page,
  }) => {
    // A strength past the top opens at the top.
    await page.goto(`./?engine=${engine}&style=maxi&fabric=chiffon&breeze=99&wind=0&debug`);
    await expectEngineRunning(page, engine);
    await expect.poll(() => leanX(page)).toBeGreaterThan(0.05);
    await openTab(page, 'Motion');
    await expect(option(page, 'Strong')).toHaveAttribute('aria-pressed', 'true');
    await option(page, 'Right').click(); // from the right, so it blows to the left
    await expect.poll(() => leanX(page)).toBeLessThan(-0.05);
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(800);
      const cloth = await readCloth(page);
      const positions = cloth.positions!;
      const triangles = new Uint32Array(cloth.triangles!);
      const crossings =
        crossingEdges(new Float32Array(positions), triangles) -
        crossingEdges(new Float32Array(cloth.rest!), triangles);
      expect(crossings, 'edges through the cloth itself').toBeLessThan(MAX_CROSSINGS);
      expect(stretch(positions, cloth.rest!, cloth.triangles!).max).toBeLessThan(MAX_EDGE_STRETCH);
      expect(maxPenetration(positions, cloth.colliders)).toBeLessThan(0.01);
    }
  });
}
