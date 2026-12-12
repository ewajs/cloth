import { readCloth, maxPenetration, stretch } from './cloth';
import { expect, expectEngineRunning, test } from './fixtures';

/** How long the cloth gets to settle from rest before it is measured, ms. */
const SETTLE_MS = 5000;

const ENGINES = ['nedo', 'jolt'] as const;
const DISPLAYS = ['hanger', 'form'] as const;
const STYLES = ['slip', 'long-v', 'babydoll'] as const;

for (const engine of ENGINES) {
  for (const display of DISPLAYS) {
    for (const style of STYLES) {
      test(`${engine} on the ${display}, ${style}: settles sanely`, async ({ page }) => {
        await page.goto(`./?engine=${engine}&display=${display}&style=${style}&debug`);
        await expectEngineRunning(page, engine);
        await page.waitForTimeout(SETTLE_MS);
        const cloth = await readCloth(page);
        const positions = cloth.positions!;
        expect(positions.every(Number.isFinite), 'positions are finite').toBe(true);

        const depth = maxPenetration(positions, cloth.colliders);
        const s = stretch(positions, cloth.rest!, cloth.triangles!);
        const metrics = `penetration ${(depth * 1000).toFixed(1)} mm, stretch mean ${s.mean.toFixed(3)} max ${s.max.toFixed(2)}`;
        test.info().annotations.push({ type: 'metrics', description: metrics });
        console.log(`${engine} ${display} ${style}: ${metrics}`);

        // Hard limits: nothing sinks into the floor or the dress form more than a few mm, and the
        // fabric does not stretch on average (it did by up to 70% in NeDO's straps before #18).
        expect(depth, 'deepest point inside a collider (m)').toBeLessThan(0.01);
        expect(s.mean, 'mean edge stretch').toBeLessThan(1.03);
      });
    }
  }
}
