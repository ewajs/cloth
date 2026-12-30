import { crossingEdges } from '../test/selfIntersection';
import { readCloth, maxPenetration, sampleMotion, stretch } from './cloth';
import { expect, expectEngineRunning, test, type Page } from './fixtures';

/** How long the cloth gets to settle from rest before it is measured, ms. */
const SETTLE_MS = 5000;

const ENGINES = ['veil', 'nedo', 'jolt'] as const;

/** How long a hung cloth gets to come to rest before it is watched, ms. */
const REST_MS = 10_000;
/**
 * Least the breeze must move the cloth's centroid within 5 s, m (the form holds it closer). Both
 * engines should look about as lively: satin sways 17-19 cm on the hanger and 8 cm on the form in
 * either (NeDO's `WIND_GAIN`); before that gain NeDO managed 11 and 5, which these floors reject.
 */
const MIN_SWAY = { hanger: 0.13, form: 0.06 } as const;
/**
 * Worst single edge allowed, as length over rest length. On Dec 13 the worst were 1.20 (NeDO) and
 * 1.75 (Jolt, the hoodie in XS); before Jolt's self-collision push was capped, its hoodie's edges
 * flickered to nearly 3 (docs/engines.md).
 */
const MAX_EDGE_STRETCH = 2;
const DISPLAYS = ['hanger', 'form'] as const;
const STYLES = ['slip', 'long-v', 'babydoll', 'maxi', 'chemise', 'tank'] as const;

/** Lets the cloth settle from rest at `query`, then checks it is finite, outside colliders and not stretched. */
async function expectSettlesSanely(page: Page, engine: string, query: string, label: string) {
  await page.goto(`./?engine=${engine}&${query}&debug`);
  await expectEngineRunning(page, engine);
  await page.waitForTimeout(SETTLE_MS);
  const cloth = await readCloth(page);
  const positions = cloth.positions!;
  expect(positions.every(Number.isFinite), 'positions are finite').toBe(true);

  const depth = maxPenetration(positions, cloth.colliders);
  const s = stretch(positions, cloth.rest!, cloth.triangles!);
  const metrics = `penetration ${(depth * 1000).toFixed(1)} mm, stretch mean ${s.mean.toFixed(3)} max ${s.max.toFixed(2)}`;
  test.info().annotations.push({ type: 'metrics', description: metrics });
  console.log(`${label}: ${metrics}`);

  // Hard limits: nothing sinks into the floor or the dress form more than a few mm, and the
  // fabric does not stretch on average (it did by up to 70% in NeDO's straps before #18).
  expect(depth, 'deepest point inside a collider (m)').toBeLessThan(0.01);
  expect(s.mean, 'mean edge stretch').toBeLessThan(1.03);
  expect(s.max, 'worst edge stretch').toBeLessThan(MAX_EDGE_STRETCH);
  return positions;
}

for (const engine of ENGINES) {
  for (const display of DISPLAYS) {
    for (const style of STYLES) {
      test(`${engine} on the ${display}, ${style}: settles sanely`, async ({ page }) => {
        await expectSettlesSanely(
          page,
          engine,
          `display=${display}&style=${style}`,
          `${engine} ${display} ${style}`,
        );
      });
    }
  }
  // The smallest and largest dress forms, each with its graded garment.
  for (const size of ['xs', 'xl']) {
    test(`${engine} on the form, size ${size}: settles sanely`, async ({ page }) => {
      await expectSettlesSanely(
        page,
        engine,
        `display=form&style=long-v&size=${size}`,
        `${engine} ${size}`,
      );
    });
  }
  // Try-on bodies: a full bust over a narrow waist in its recommended size, and a pear shape in a
  // size larger than recommended (looser), each over the reshaped form.
  for (const [body, size, style] of [
    ['107-60-84', 'xl', 'slip'],
    ['80-62-112', 'xl', 'maxi'],
    ['92-90-98', 'l', 'babydoll'],
  ] as const) {
    test(`${engine} on a ${body} try-on form, ${style}: settles sanely`, async ({ page }) => {
      await expectSettlesSanely(
        page,
        engine,
        `display=form&style=${style}&size=${size}&body=${body}`,
        `${engine} body ${body}`,
      );
    });
  }
  // The lightest fabric, on the longest style over the form: the likeliest to misbehave.
  test(`${engine} on the form, long V in chiffon: settles sanely`, async ({ page }) => {
    await expectSettlesSanely(
      page,
      engine,
      'display=form&style=long-v&fabric=chiffon',
      `${engine} chiffon`,
    );
  });
  // The heaviest fabric, on the longest style hanging from its straps: the likeliest to stretch.
  test(`${engine} on the hanger, maxi in velvet: settles sanely`, async ({ page }) => {
    await expectSettlesSanely(
      page,
      engine,
      'display=hanger&style=maxi&fabric=velvet',
      `${engine} velvet`,
    );
  });
  // The tee, over the form with arms, oversized and fitted: in each of its fabrics, the smallest and
  // largest sizes and a try-on body. Its sleeves must stay outside the arms, and it must stay up on the shoulders.
  // The hoodie, with its long sleeves and its hood falling onto the back, likewise; and the shirt,
  // with its collar and cuffs.
  for (const [garment, query, label] of [
    ['tee', 'fabric=jersey', 'jersey'],
    ['tee', 'fabric=cotton', 'cotton'],
    ['tee', 'size=xs', 'size xs'],
    ['tee', 'size=xl', 'size xl'],
    ['tee', 'size=xl&body=107-60-84', 'a 107-60-84 try-on form'],
    ['tee', 'style=fitted&fabric=jersey', 'fitted, jersey'],
    ['tee', 'style=fitted&fabric=cotton', 'fitted, cotton'],
    ['tee', 'style=fitted&size=xs', 'fitted, size xs'],
    ['tee', 'style=fitted&size=xl', 'fitted, size xl'],
    ['tee', 'style=fitted&size=xl&body=107-60-84', 'fitted, a 107-60-84 try-on form'],
    ['hoodie', 'fabric=fleece', 'fleece'],
    ['hoodie', 'fabric=jersey', 'jersey'],
    ['hoodie', 'size=xs', 'size xs'],
    ['hoodie', 'size=xl&body=107-60-84', 'a 107-60-84 try-on form'],
    ['shirt', 'fabric=cotton', 'cotton'],
    ['shirt', 'fabric=satin', 'satin'],
    ['shirt', 'fabric=chiffon', 'chiffon'],
    ['shirt', 'size=xs', 'size xs'],
    ['shirt', 'size=xl&body=107-60-84', 'a 107-60-84 try-on form'],
  ] as const) {
    test(`${engine}, the ${garment} in ${label}: settles sanely`, async ({ page }) => {
      const cloth = await expectSettlesSanely(
        page,
        engine,
        `garment=${garment}&${query}`,
        `${engine} ${garment} ${label}`,
      );
      const top = Math.max(...cloth.filter((_, i) => i % 3 === 1));
      expect(top, `highest point of the ${garment} (m), on the shoulders`).toBeGreaterThan(
        TOP_STAYS_UP,
      );
    });
  }
}

/** A top's highest point must stay above this after settling: it rests on the shoulders, 1.5 m. */
const TOP_STAYS_UP = 1.45;

// Tops on the hanger: held by their shoulder seams on the bar (its top about 1.73-1.78 m), with
// nothing inside them they fall flat and their sleeves drop. They must stay on the bar, stay sane,
// and keep the sleeves and the back from going through the front, also after a drag and in the
// breeze (Jolt pushes its own cloth apart; NeDO learned to).
for (const engine of ENGINES) {
  for (const [garment, query, label] of [
    ['tee', 'fabric=jersey', 'jersey'],
    ['tee', 'fabric=cotton&size=xl', 'cotton, size xl'],
    ['tee', 'style=fitted&fabric=jersey', 'fitted, jersey'],
    ['tee', 'style=fitted&fabric=cotton&size=xl', 'fitted, cotton, size xl'],
    ['hoodie', 'fabric=fleece', 'fleece'],
    ['shirt', 'fabric=cotton', 'cotton'],
    ['shirt', 'fabric=chiffon&size=xs', 'chiffon, size xs'],
  ] as const) {
    test(`${engine}, the ${garment} on the hanger in ${label}: settles sanely, through a drag and the breeze`, async ({
      page,
    }) => {
      const cloth = await expectSettlesSanely(
        page,
        engine,
        `garment=${garment}&display=hanger&${query}`,
        `${engine} ${garment} on the hanger, ${label}`,
      );
      const top = Math.max(...cloth.filter((_, i) => i % 3 === 1));
      expect(top, `highest point of the ${garment} (m), on the bar`).toBeGreaterThan(
        TOP_STAYS_ON_BAR,
      );
      const reading = await readCloth(page);
      const triangles = new Uint32Array(reading.triangles!);
      // The cut itself has a few crossings (where the sleeves join, in the drape's waves): count
      // only the ones the hanging and the breeze add.
      const cut = crossingEdges(new Float32Array(reading.rest!), triangles);
      const atRest = crossingEdges(new Float32Array(cloth), triangles) - cut;

      // Pull the hem to the side and let go, then turn the breeze on for a while.
      await page.mouse.move(700, 560);
      await page.mouse.down();
      for (let i = 1; i <= 15; i++) await page.mouse.move(700 + i * 10, 560 - i * 3);
      await page.mouse.up();
      await page
        .locator('cloth-panel')
        .getByRole('button', { name: 'Breeze', exact: true })
        .click();
      await page.waitForTimeout(4000);
      const windy = await readCloth(page);
      const positions = windy.positions!;
      const s = stretch(positions, windy.rest!, windy.triangles!);
      const blown = crossingEdges(new Float32Array(positions), triangles) - cut;
      console.log(
        `${engine} ${garment} on the hanger, ${label}: ${cut} crossing edges in the cut, ${atRest} more at rest, ${blown} more in the breeze; breeze stretch max ${s.max.toFixed(2)}`,
      );
      expect(atRest, 'edges through the cloth itself at rest').toBeLessThan(MAX_HANGER_CROSSINGS);
      expect(blown, 'edges through the cloth itself in the breeze').toBeLessThan(
        MAX_HANGER_CROSSINGS,
      );
      expect(s.max, 'worst edge stretch in the breeze').toBeLessThan(MAX_EDGE_STRETCH);
      expect(Math.max(...positions.filter((_, i) => i % 3 === 1))).toBeGreaterThan(
        TOP_STAYS_ON_BAR,
      );
    });
  }
}

/** A top on the hanger must keep its highest point above this: its seams rest on the bar. */
const TOP_STAYS_ON_BAR = 1.7;
/**
 * Edges allowed through the cloth itself on a top on the hanger, beyond those already in its cut.
 * On Dec 13 NeDO added at most 2 and Jolt up to 123 (the jersey tee, its folds pressed together in
 * the breeze).
 */
const MAX_HANGER_CROSSINGS = 250;

// The jeans, on the legs form: held up by their pinned waistband (1.09 m), the legs must hang to
// the base and break there without stretching, stay outside the form, and keep the inner thighs from going
// through each other (Jolt pushes its own cloth apart; NeDO learned to).
for (const engine of ENGINES) {
  for (const [query, label] of [
    ['fabric=denim', 'denim'],
    ['size=xs', 'size xs'],
    ['size=xl', 'size xl'],
    ['size=xl&body=100-80-112', 'a 100-80-112 try-on form'],
  ] as const) {
    test(`${engine}, the jeans in ${label}: settle sanely, on the waist`, async ({ page }) => {
      const cloth = await expectSettlesSanely(
        page,
        engine,
        `garment=jeans&${query}`,
        `${engine} jeans ${label}`,
      );
      const heights = Array.from(cloth).filter((_, i) => i % 3 === 1);
      expect(Math.max(...heights), 'the waistband (m), held at the waist').toBeGreaterThan(1.07);
      const hem = Math.min(...heights);
      // The hems rest on the form's base (its top at 0.022 m), where their extra length breaks.
      expect(hem, 'the hems (m), on the base and not through it').toBeGreaterThan(0.018);
      expect(hem).toBeLessThan(0.06);
      const reading = await readCloth(page);
      const crossing = crossingEdges(new Float32Array(cloth), new Uint32Array(reading.triangles!));
      console.log(`${engine} jeans ${label}: ${crossing} crossing edges`);
      expect(crossing, 'edges through the cloth itself (the inner thighs)').toBeLessThan(
        MAX_JEANS_CROSSINGS,
      );
    });
  }
}

/**
 * Edges allowed to pass through the jeans themselves after settling. On Dec 13 there were none on
 * either engine; a few would be a pinch at the crotch, more the inner thighs passing through.
 */
const MAX_JEANS_CROSSINGS = 5;

// The skirt falls from the flat cone it is cut as: it must gather around the legs without
// stretching, hang to about the knee from a waistband that stays put, keep outside the form, and not
// fold through itself.
for (const engine of ENGINES) {
  for (const [query, label] of [
    ['fabric=satin', 'satin'],
    ['fabric=chiffon', 'chiffon'],
    ['fabric=cotton', 'cotton'],
    ['fabric=jersey', 'jersey'],
    ['fabric=velvet', 'velvet'],
    ['size=xs', 'size xs'],
    ['size=xl', 'size xl'],
    ['size=xl&body=100-80-112', 'a 100-80-112 try-on form'],
  ] as const) {
    test(`${engine}, the skirt in ${label}: settles sanely, from the waist`, async ({ page }) => {
      const cloth = await expectSettlesSanely(
        page,
        engine,
        `garment=skirt&${query}`,
        `${engine} skirt ${label}`,
      );
      const heights = Array.from(cloth).filter((_, i) => i % 3 === 1);
      expect(Math.max(...heights), 'the waistband (m), held at the waist').toBeGreaterThan(1.09);
      const hem = Math.min(...heights);
      expect(hem, 'the hem (m), about the knee').toBeGreaterThan(0.38);
      expect(hem).toBeLessThan(0.5);
      const reading = await readCloth(page);
      const crossing = crossingEdges(new Float32Array(cloth), new Uint32Array(reading.triangles!));
      console.log(`${engine} skirt ${label}: ${crossing} crossing edges`);
      expect(crossing, 'edges through the cloth itself').toBeLessThan(MAX_SKIRT_CROSSINGS);
    });
  }
}

/** Edges allowed to pass through the skirt itself after settling (a pinched fold or two). */
const MAX_SKIRT_CROSSINGS = 40;

// The breeze pushes the cloth into the dress form: it must still stay outside it, and sane.
for (const engine of ENGINES) {
  test(`${engine} on the form in the breeze: stays outside the form`, async ({ page }) => {
    await page.goto(`./?engine=${engine}&display=form&style=maxi&debug`);
    await expectEngineRunning(page, engine);
    await page.locator('cloth-panel').getByRole('button', { name: 'Breeze', exact: true }).click();
    let deepest = 0;
    for (let i = 0; i < 5; i++) {
      await page.waitForTimeout(1500);
      const cloth = await readCloth(page);
      expect(cloth.positions!.every(Number.isFinite), 'positions are finite').toBe(true);
      deepest = Math.max(deepest, maxPenetration(cloth.positions!, cloth.colliders));
      expect(stretch(cloth.positions!, cloth.rest!, cloth.triangles!).mean).toBeLessThan(1.03);
    }
    console.log(`${engine} breeze: penetration ${(deepest * 1000).toFixed(1)} mm`);
    expect(deepest, 'deepest point inside a collider (m)').toBeLessThan(0.01);
  });
}

// A hung cloth stops bouncing, and the breeze then visibly moves it. NeDO used to bounce up and
// down by ~12 cm forever on the hanger (its default gravity-based first guess fed energy back at our
// 1/120 s step); single snapshots couldn't see that, so this watches over time. Only the bounce is
// checked: Jolt's slip on the hanger keeps slowly twisting (3-5 cm/s) without going up and down.
for (const engine of ENGINES) {
  for (const display of DISPLAYS) {
    test(`${engine} on the ${display}: stops bouncing, then sways in the breeze`, async ({
      page,
    }) => {
      await page.goto(`./?engine=${engine}&display=${display}&debug`);
      await expectEngineRunning(page, engine);
      await page.waitForTimeout(REST_MS);
      const still = await sampleMotion(page, 2000);
      console.log(
        `${engine} ${display} at rest: bounce ${(still.bounce * 100).toFixed(2)} cm, speed ${(still.speed * 100).toFixed(2)} cm/s`,
      );
      expect(still.bounce, 'range of the mean height at rest (m)').toBeLessThan(0.005);

      const [x0, z0] = still.centers.at(-1)!;
      await page
        .locator('cloth-panel')
        .getByRole('button', { name: 'Breeze', exact: true })
        .click();
      const windy = await sampleMotion(page, 5000);
      const sway = Math.max(...windy.centers.map(([x, z]) => Math.hypot(x - x0, z - z0)));
      console.log(`${engine} ${display} breeze: centroid moved ${(sway * 100).toFixed(1)} cm`);
      expect(sway, 'how far the breeze moves the cloth (m)').toBeGreaterThan(MIN_SWAY[display]);
    });
  }
}
