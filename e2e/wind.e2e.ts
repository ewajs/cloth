import { crossingEdges } from '../test/selfIntersection';
import { maxPenetration, readCloth, stretch } from './cloth';
import { expect, expectEngineRunning, panel, test, type Page } from './fixtures';

const breeze = (page: Page) => panel(page).getByRole('button', { name: 'Breeze', exact: true });
const strength = (page: Page) => panel(page).getByRole('slider', { name: 'Wind strength' });
const dial = (page: Page) => panel(page).getByRole('slider', { name: 'Wind direction' });

/** How far the cloth's middle sits along +X from its rest shape, m: which way it leans. */
const leanX = (page: Page) =>
  page.evaluate(() => {
    const now = window.cloth!.positions()!;
    const rest = window.cloth!.restPositions()!;
    let sum = 0;
    for (let i = 0; i < now.length; i += 3) sum += now[i] - rest[i];
    return sum / (now.length / 3);
  });

test('the breeze brings its strength and direction, by mouse and keyboard, into the link', async ({
  page,
}) => {
  await page.goto('./?debug');
  await expectEngineRunning(page, 'veil');
  await expect(dial(page)).toHaveCount(0);
  await breeze(page).click();
  await expect(page).toHaveURL(/[?&]breeze(&|$)/);
  await expect(dial(page)).toBeInViewport({ ratio: 1 }); // opened past the panel's edge
  await expect(strength(page)).toHaveAttribute('aria-valuetext', '100%');

  await strength(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(strength(page)).toHaveAttribute('aria-valuetext', '110%');
  await expect(page).toHaveURL(/breeze=1\.1/);
  await page.keyboard.press('Home');
  await expect(page).toHaveURL(/breeze=0\.4/);

  // The default heading is 34 degrees: arrows go to whole steps from there.
  await dial(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(dial(page)).toHaveAttribute('aria-valuenow', '45');
  await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Back and right');
  await page.keyboard.press('ArrowLeft');
  await expect(dial(page)).toHaveAttribute('aria-valuenow', '30');
  await expect(page).toHaveURL(/breeze=0\.4&wind=30/);

  // Dragging on the dial points the wind at the pointer: here, to the left.
  const box = (await dial(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 2, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(dial(page)).toHaveAttribute('aria-valuetext', 'To the left');
  await expect(page).toHaveURL(/wind=180/);

  // Off, the link is back to calm; on again, the wind is as it was left.
  await breeze(page).click();
  await expect(page).not.toHaveURL(/breeze|wind/);
  await breeze(page).click();
  await expect(page).toHaveURL(/breeze=0\.4&wind=180/);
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
    await dial(page).focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('PageUp');
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'To the left');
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
