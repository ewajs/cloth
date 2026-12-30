import { appendFileSync, mkdirSync } from 'node:fs';
import { devices } from '@playwright/test';
import type { ColliderSpec } from '../src/engines/types';
import {
  TURN_PEAK_SPEED,
  TURN_SECONDS,
  WALK_PEAK_SPEED,
  WALK_SECONDS,
  poseCollider,
  type FormPose,
} from '../src/scene/formMotion';
import { crossingEdges } from '../test/selfIntersection';
import { maxPenetration, sampleMotion, stretch } from './cloth';
import { expect, expectEngineRunning, panel, test, type Page } from './fixtures';

/** How long the cloth gets to settle on the form before it is moved, ms. */
const SETTLE_MS = 4000;
/** How long the form takes to ease to a stop (`EASE_SECONDS`), with a margin, ms. */
const STOP_MS = 2000;
/** Where the screenshots of a turning form go (git-ignored). */
const SHOTS = 'test-report/motion';

/** The body's colliders (the floor left out: only the form moves, and jeans rest on their base). */
function body(colliders: readonly ColliderSpec[]): ColliderSpec[] {
  return colliders.filter((c) => c.type !== 'plane');
}

/** The Sway button. */
function sway(page: Page) {
  return panel(page).getByRole('button', { name: 'Sway', exact: true });
}

/** The Walk button. */
function walk(page: Page) {
  return panel(page).getByRole('button', { name: 'Walk', exact: true });
}

/** The largest bend of any joint in `pose`, radians. */
function bend(pose: FormPose): number {
  return Math.max(...[...pose.limbs.hip, ...pose.limbs.knee].map(Math.abs));
}

/** Drags on the empty stage to bring the camera a quarter turn round, to the form's side. */
async function toTheSide(page: Page): Promise<void> {
  const { height } = page.viewportSize()!;
  // OrbitControls turns a full circle per canvas height dragged.
  await page.mouse.move(120, height - 120);
  await page.mouse.down();
  await page.mouse.move(120 + height / 4, height - 120, { steps: 12 });
  await page.mouse.up();
}

function pose(page: Page): Promise<FormPose> {
  return page.evaluate(() => window.cloth!.pose()!);
}

/** What the page keeps of the last frames (see `recordForm`). */
interface FormHistory {
  poses: FormPose[];
  forms: (readonly ColliderSpec[])[];
}

/**
 * Keeps the form's last poses and colliders in the page, one per frame, so a reading of the cloth
 * can be matched with the form it was simulated on: GPU engines hand positions back a few frames
 * late.
 */
async function recordForm(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as FormHistory;
    w.poses = [];
    w.forms = [];
    const tick = () => {
      w.poses.push(window.cloth!.pose()!);
      w.forms.push(window.cloth!.colliders());
      if (w.poses.length > 16) w.poses.shift();
      if (w.forms.length > 16) w.forms.shift();
      requestAnimationFrame(tick);
    };
    tick();
  });
}

/** The cloth now, and the form on the last frames (see `recordForm`). */
function reading(page: Page): Promise<FormHistory & { positions: number[] | null; fps: number }> {
  return page.evaluate(() => ({
    positions: window.cloth!.positions(),
    poses: (window as unknown as FormHistory).poses.slice(),
    forms: (window as unknown as FormHistory).forms.slice(),
    fps: (document.querySelector('cloth-panel') as unknown as { fps: number }).fps,
  }));
}

/**
 * How deep the cloth sits in the form, m: against the form as it stood on each of the last frames,
 * the least of them being the frame the cloth was read on.
 */
function penetration(
  positions: readonly number[],
  forms: readonly (readonly ColliderSpec[])[],
): number {
  return Math.min(...forms.map((form) => maxPenetration(positions, body(form))));
}

interface Measured {
  /** Deepest the cloth sat in the form, mm. */
  readonly depth: number;
  /** Worst edge, as length over rest length. */
  readonly edge: number;
  /** Most edges crossing another part of the cloth. */
  readonly crossings: number;
  /** Lowest frame rate the panel reported. */
  readonly fps: number;
}

/** Watches the cloth for `ms`, reading it every 200 ms. */
async function measure(
  page: Page,
  ms: number,
  shape: { rest: number[]; triangles: number[] },
  shot?: string,
): Promise<Measured> {
  let [depth, edge, crossings, fps] = [0, 0, 0, Infinity];
  const start = Date.now();
  const triangles = new Uint32Array(shape.triangles);
  for (let i = 0; Date.now() - start < ms; i++) {
    const r = await reading(page);
    // Nothing to read while a garment is being swapped (a nightgown's form gets its legs to walk).
    if (!r.positions) {
      await page.waitForTimeout(200);
      continue;
    }
    depth = Math.max(depth, penetration(r.positions, r.forms));
    edge = Math.max(edge, stretch(r.positions, shape.rest, shape.triangles).max);
    if (i % 3 === 0)
      crossings = Math.max(crossings, crossingEdges(new Float32Array(r.positions), triangles));
    fps = Math.min(fps, r.fps);
    if (shot && i === 12) await page.screenshot({ path: shot });
    await page.waitForTimeout(200);
  }
  return { depth: depth * 1000, edge, crossings, fps };
}

function line(m: Measured): string {
  return `depth ${m.depth.toFixed(1)} mm, worst edge ${m.edge.toFixed(2)}, crossings ${m.crossings}, fps ${m.fps}`;
}

/** Opens `query` on `engine`, lets the cloth settle and reads what stays the same while it moves. */
async function open(page: Page, engine: string, query: string) {
  await page.goto(`./?engine=${engine}&${query}&debug`);
  await expectEngineRunning(page, engine);
  await page.waitForTimeout(SETTLE_MS);
  const shape = await page.evaluate(() => ({
    rest: window.cloth!.restPositions()!,
    triangles: window.cloth!.triangles()!,
    pinned: window.cloth!.pinned()!,
  }));
  await recordForm(page);
  return shape;
}

/** The part of the panel the sweep reads. */
interface PanelEngines {
  engines: {
    info: { id: string; capabilities: { maxTurnSpeed: number; maxStrideSpeed: number } };
  }[];
}

mkdirSync(SHOTS, { recursive: true });

for (const engine of ['veil', 'nedo', 'jolt'] as const) {
  test(`${engine}: the form turns, the garment follows it cleanly and comes to rest`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const shape = await open(page, engine, 'garment=skirt&fabric=satin');
    const still = await measure(page, 1000, shape);
    await sway(page).click();
    await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/motion=turn/);
    // Most of a cycle: out to the full turn and well on the way back.
    const moving = await measure(page, 8000, shape, `${SHOTS}/${engine}-mid-turn.png`);
    const turned = await pose(page);
    await sway(page).click();
    await page.waitForTimeout(STOP_MS);
    const stopped = await pose(page);
    await page.waitForTimeout(500);
    expect(await pose(page), 'the form stays where it stopped').toEqual(stopped);
    await page.waitForTimeout(6000);
    const after = await measure(page, 1000, shape);
    const speed = (await sampleMotion(page, 1000)).speed;
    await page.screenshot({ path: `${SHOTS}/${engine}-stopped.png` });
    console.log(
      `${engine} skirt: still ${line(still)} | moving ${line(moving)} | after ${line(after)}, speed ${(speed * 100).toFixed(1)} cm/s`,
    );

    expect(turned.yaw !== 0 || turned.lean !== 0, 'the form moved').toBe(true);
    // The pins went with the form: each is where its rest point is in the form's pose.
    const r = await reading(page);
    const pins = shape.pinned.map((v) => {
      const at = (p: readonly number[]) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]] as const;
      const [want] = [poseCollider({ type: 'sphere', center: at(shape.rest), radius: 0 }, stopped)];
      const got = at(r.positions!);
      return want.type === 'sphere'
        ? Math.hypot(...got.map((x, k) => x - want.center[k]))
        : Infinity;
    });
    expect(Math.max(...pins), 'pins off their place on the form (m)').toBeLessThan(0.005);
    // Bounds with room over what was measured (docs/engines.md, "A form that moves").
    expect(moving.depth, 'deepest in the form while moving (mm)').toBeLessThan(15);
    expect(moving.edge, 'worst edge while moving').toBeLessThan(2.2);
    expect(after.depth, 'deepest in the form at rest (mm)').toBeLessThan(10);
    expect(after.edge, 'worst edge at rest').toBeLessThan(1.6);
    expect(after.crossings, 'crossing edges at rest').toBeLessThanOrEqual(still.crossings + 10);
    expect(speed, 'mean vertex speed at rest (m/s)').toBeLessThan(0.1);
  });
}

for (const engine of ['veil', 'nedo', 'jolt'] as const) {
  test(`${engine}: the form walks, the skirt moves with its legs and comes to rest`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const shape = await open(page, engine, 'garment=skirt&fabric=satin');
    const still = await measure(page, 1000, shape);
    await walk(page).click();
    await expect(walk(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/motion=walk/);
    const front = await measure(page, 4000, shape, `${SHOTS}/${engine}-walk-front.png`);
    const walking = await pose(page);
    await toTheSide(page);
    const side = await measure(page, 4000, shape, `${SHOTS}/${engine}-walk-side.png`);
    await walk(page).click();
    await page.waitForTimeout(STOP_MS);
    expect(bend(await pose(page)), 'the form stands straight again').toBe(0);
    await page.waitForTimeout(5000);
    const after = await measure(page, 1000, shape);
    const speed = (await sampleMotion(page, 1000)).speed;
    console.log(
      `${engine} skirt walking: still ${line(still)} | front ${line(front)} | side ${line(side)} | after ${line(after)}, speed ${(speed * 100).toFixed(1)} cm/s`,
    );

    expect(bend(walking), 'the legs moved').toBeGreaterThan(0.05);
    for (const moving of [front, side]) {
      expect(moving.depth, 'deepest in the form while walking (mm)').toBeLessThan(15);
      expect(moving.edge, 'worst edge while walking').toBeLessThan(2.2);
    }
    expect(after.depth, 'deepest in the form at rest (mm)').toBeLessThan(10);
    expect(after.edge, 'worst edge at rest').toBeLessThan(1.6);
    expect(after.crossings, 'crossing edges at rest').toBeLessThanOrEqual(still.crossings + 10);
    expect(speed, 'mean vertex speed at rest (m/s)').toBeLessThan(0.1);
  });
}

test('Walk is offered where there are legs, one motion at a time, and a new garment starts standing', async ({
  page,
}) => {
  // A top has no legs under it.
  await page.goto('./?engine=jolt&garment=tee&debug');
  await expectEngineRunning(page, 'jolt');
  await expect(walk(page)).toHaveCount(0);
  await page.goto('./?engine=jolt&garment=skirt&motion=walk&debug');
  await expectEngineRunning(page, 'jolt');
  await expect(walk(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
  // Another garment on the same form is built on a standing form, which then walks on.
  await panel(page).getByRole('button', { name: 'Jeans', exact: true }).click();
  await expectEngineRunning(page, 'jolt');
  await expect(page).toHaveURL(/motion=walk/);
  await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
  await sway(page).click();
  await expect(walk(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/motion=turn/);
  await walk(page).click();
  await panel(page).getByRole('button', { name: 'T-shirt', exact: true }).click();
  await expect(page).not.toHaveURL(/motion/);
});

test('a nightgown walks on the dress form on legs, from the hanger too', async ({ page }) => {
  await page.goto('./?engine=jolt&debug');
  await expectEngineRunning(page, 'jolt');
  const still = (await page.evaluate(() => window.cloth!.colliders())).length;
  await walk(page).click();
  await expect(page).toHaveURL(/display=form.*motion=walk|motion=walk.*display=form/);
  await expectEngineRunning(page, 'jolt');
  await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
  // The form brought its legs: 16 more capsules than the dress form's.
  const dressForm = await page.evaluate(() => window.cloth!.colliders().length);
  expect(dressForm).toBeGreaterThan(still + 16);
  await walk(page).click();
  await expect(page).not.toHaveURL(/motion/);
  await expectEngineRunning(page, 'jolt');
  expect((await pose(page)).limbs.float).toBe(0);
});

test('Sway from the hanger brings the form, works from the keyboard and ends the fit map', async ({
  page,
}) => {
  await page.goto('./?engine=jolt&debug');
  await expectEngineRunning(page, 'jolt');
  await sway(page).focus();
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/display=form/);
  await expect(page).toHaveURL(/motion=turn/);
  await expectEngineRunning(page, 'jolt');
  await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await pose(page)).yaw).toBeGreaterThan(0.3);
  // The fit map measures against a form standing still: turning it on stops the form.
  await panel(page).getByRole('button', { name: 'Fit map' }).click();
  await expect(sway(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page).not.toHaveURL(/motion/);
  await expect(page).toHaveURL(/fit/);
  await sway(page).click();
  await expect(page).not.toHaveURL(/fit/);
  await expect(page).toHaveURL(/motion=turn/);
});

test('Reset puts the cloth back on the form where it has turned to', async ({ page }) => {
  const shape = await open(page, 'jolt', 'display=form');
  await sway(page).click();
  await expect.poll(async () => (await pose(page)).yaw).toBeGreaterThan(1);
  await sway(page).click();
  await page.waitForTimeout(STOP_MS);
  await panel(page).getByRole('button', { name: 'Reset cloth' }).click();
  await page.waitForTimeout(1500);
  const r = await reading(page);
  expect(penetration(r.positions!, r.forms.slice(-1)) * 1000).toBeLessThan(10);
  expect(stretch(r.positions!, shape.rest, shape.triangles).max).toBeLessThan(1.6);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a link to a moving form opens with the form still, until asked', async ({ page }) => {
    await page.goto('./?engine=jolt&display=form&motion=turn&debug');
    await expectEngineRunning(page, 'jolt');
    await expect(sway(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page).not.toHaveURL(/motion/);
    await page.waitForTimeout(1000);
    expect(await pose(page)).toMatchObject({ yaw: 0, lean: 0 });
    await sway(page).click();
    await expect.poll(async () => (await pose(page)).yaw).toBeGreaterThan(0.1);
  });
});

test.describe('in Spanish', () => {
  test.use({ locale: 'es-AR' });

  test('the button is translated', async ({ page }) => {
    await page.goto('./?engine=veil&display=form');
    await expectEngineRunning(page, 'veil');
    const button = panel(page).getByRole('button', { name: 'Vaivén', exact: true });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute(
      'title',
      'El maniquí gira de un lado al otro y la prenda lo sigue',
    );
    const caminar = panel(page).getByRole('button', { name: 'Caminar', exact: true });
    await expect(caminar).toHaveAttribute(
      'title',
      'El maniquí camina en el lugar y la prenda se mueve con sus piernas',
    );
  });
});

test.describe('on a phone', () => {
  const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices['Pixel 7'];
  test.use({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent });

  test('Sway is in the sheet and turns the form', async ({ page }) => {
    await page.goto('./?engine=jolt&display=form&debug');
    await expectEngineRunning(page, 'jolt');
    await panel(page).getByRole('button', { name: 'Show controls' }).tap();
    await sway(page).scrollIntoViewIfNeeded();
    await sway(page).tap();
    await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await pose(page)).yaw).toBeGreaterThan(0.5);
    await panel(page).getByRole('button', { name: 'Hide controls' }).tap();
    await page.screenshot({ path: `${SHOTS}/phone-mid-turn.png` });
  });

  test('Walk is in the sheet and walks the form', async ({ page }) => {
    await page.goto('./?engine=jolt&garment=skirt&debug');
    await expectEngineRunning(page, 'jolt');
    await panel(page).getByRole('button', { name: 'Show controls' }).tap();
    await walk(page).scrollIntoViewIfNeeded();
    await walk(page).tap();
    await expect(walk(page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
    await panel(page).getByRole('button', { name: 'Hide controls' }).tap();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/phone-walking.png` });
  });
});

/**
 * Not a test: how fast each engine can turn the form. `MOTION_SWEEP=nedo npx playwright test
 * motion -g sweep` runs the turn at several speeds (1 is the demo's) and appends a line per run to
 * test-report/motion/sweep.txt.
 */
test.describe('sweep', () => {
  const engine = process.env.MOTION_SWEEP;
  // `MOTION_KIND=walk` sweeps the walk instead of the turn.
  const walks = process.env.MOTION_KIND === 'walk';
  const button = walks ? walk : sway;
  test.skip(!engine, 'set MOTION_SWEEP to an engine id');
  // `demo` is the speed the demo runs the engine at (its `maxTurnSpeed` at most).
  const speeds = (process.env.MOTION_SPEEDS ?? 'demo,1,1.5,2')
    .split(',')
    .map((s) => (s === 'demo' ? null : Number(s)));
  const looks = (
    process.env.MOTION_LOOKS ??
    'garment=skirt&fabric=satin,display=form&style=maxi,display=form,garment=tee,garment=jeans'
  ).split(',');
  for (const look of looks) {
    for (const speed of speeds) {
      test(`${engine} ${walks ? 'walk' : 'turn'} ${look} at ${speed ?? 'demo'}x`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const shape = await open(page, engine!, look);
        const still = await measure(page, 1000, shape);
        await page.evaluate((s) => window.cloth!.motionSpeed(s), speed);
        // How fast the clock runs: as asked, or as the engine's limit lets it.
        const limit = await page.evaluate(
          () =>
            (document.querySelector('cloth-panel') as unknown as PanelEngines).engines.find(
              (e) => e.info.id === window.cloth!.engineId(),
            )!.info.capabilities,
        );
        const [peak, cycle] = walks
          ? [WALK_PEAK_SPEED, WALK_SECONDS]
          : [TURN_PEAK_SPEED, TURN_SECONDS];
        const pace =
          speed ?? Math.min(1, (walks ? limit.maxStrideSpeed : limit.maxTurnSpeed) / peak);
        await button(page).click();
        // A nightgown's form is swapped for the one on legs: wait for its garment.
        if (walks) await page.waitForTimeout(1500);
        if (walks) await expectEngineRunning(page, engine!);
        if (walks && process.env.MOTION_SIDE) await toTheSide(page);
        const moving = await measure(
          page,
          (walks ? 8 : (1.25 * cycle) / pace + 1.5) * 1000,
          shape,
          `${SHOTS}/sweep-${engine}-${walks ? 'walk-' : ''}${look.replace(/\W+/g, '-')}-${speed}.png`,
        );
        await button(page).click();
        const stopping = await measure(page, STOP_MS, shape);
        await page.waitForTimeout(6000);
        const after = await measure(page, 1000, shape);
        const rest = (await sampleMotion(page, 1000)).speed;
        const text = `${engine} ${look} ${speed === null ? 'demo' : `x${speed}`} (${walks ? 'walk, ' : ''}${(pace * peak).toFixed(2)} rad/s): still ${line(still)} | moving ${line(moving)} | stopping ${line(stopping)} | after ${line(after)}, speed ${(rest * 100).toFixed(1)} cm/s`;
        console.log(text);
        appendFileSync(`${SHOTS}/sweep.txt`, `${text}\n`);
      });
    }
  }
});
