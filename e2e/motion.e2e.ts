import { appendFileSync, mkdirSync } from 'node:fs';
import { devices } from '@playwright/test';
import type { ColliderSpec } from '../src/engines/types';
import {
  TURN_PEAK_SPEED,
  TURN_SECONDS,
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

function pose(page: Page): Promise<FormPose> {
  return page.evaluate(() => window.cloth!.pose()!);
}

/**
 * Keeps the form's last poses in the page, one per frame, so a reading of the cloth can be matched
 * with the pose it was simulated in: GPU engines hand positions back a few frames late.
 */
async function recordPoses(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { poses: FormPose[] };
    w.poses = [];
    const tick = () => {
      w.poses.push(window.cloth!.pose()!);
      if (w.poses.length > 16) w.poses.shift();
      requestAnimationFrame(tick);
    };
    tick();
  });
}

/** The cloth now, and the poses of the last frames (see `recordPoses`). */
function reading(page: Page): Promise<{ positions: number[]; poses: FormPose[]; fps: number }> {
  return page.evaluate(() => ({
    positions: window.cloth!.positions()!,
    poses: (window as unknown as { poses: FormPose[] }).poses.slice(),
    fps: (document.querySelector('cloth-panel') as unknown as { fps: number }).fps,
  }));
}

/**
 * How deep the cloth sits in the form, m: against the form as it stood on each of the last frames,
 * the least of them being the frame the cloth was read on.
 */
function penetration(
  positions: readonly number[],
  rest: readonly ColliderSpec[],
  poses: readonly FormPose[],
): number {
  return Math.min(
    ...poses.map((p) =>
      maxPenetration(
        positions,
        rest.map((c) => poseCollider(c, p)),
      ),
    ),
  );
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
  rest: readonly ColliderSpec[],
  shape: { rest: number[]; triangles: number[] },
  shot?: string,
): Promise<Measured> {
  let [depth, edge, crossings, fps] = [0, 0, 0, Infinity];
  const start = Date.now();
  const triangles = new Uint32Array(shape.triangles);
  for (let i = 0; Date.now() - start < ms; i++) {
    const r = await reading(page);
    depth = Math.max(depth, penetration(r.positions, rest, r.poses));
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
    colliders: window.cloth!.colliders(),
  }));
  await recordPoses(page);
  return { ...shape, colliders: body(shape.colliders) };
}

/** The part of the panel the sweep reads. */
interface PanelEngines {
  engines: { info: { id: string; capabilities: { maxTurnSpeed: number } } }[];
}

mkdirSync(SHOTS, { recursive: true });

for (const engine of ['nedo', 'jolt'] as const) {
  test(`${engine}: the form turns, the garment follows it cleanly and comes to rest`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const shape = await open(page, engine, 'garment=skirt&fabric=satin');
    const still = await measure(page, 1000, shape.colliders, shape);
    await sway(page).click();
    await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/motion=turn/);
    // Most of a cycle: out to the full turn and well on the way back.
    const moving = await measure(
      page,
      8000,
      shape.colliders,
      shape,
      `${SHOTS}/${engine}-mid-turn.png`,
    );
    const turned = await pose(page);
    await sway(page).click();
    await page.waitForTimeout(STOP_MS);
    const stopped = await pose(page);
    await page.waitForTimeout(500);
    expect(await pose(page), 'the form stays where it stopped').toEqual(stopped);
    await page.waitForTimeout(6000);
    const after = await measure(page, 1000, shape.colliders, shape);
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
      const got = at(r.positions);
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

test('Veil keeps the form still, and says so', async ({ page }) => {
  await page.goto('./?engine=veil&display=form&motion=turn&debug');
  await expectEngineRunning(page, 'veil');
  await expect(sway(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(sway(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(panel(page).locator('#motion-note')).toHaveText("The form can't move on Veil yet", {
    useInnerText: true,
  });
  await page.waitForTimeout(1500);
  expect(await pose(page)).toEqual({ yaw: 0, lean: 0 });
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
  const stopped = await pose(page);
  expect(penetration(r.positions, shape.colliders, [stopped]) * 1000).toBeLessThan(10);
  expect(stretch(r.positions, shape.rest, shape.triangles).max).toBeLessThan(1.6);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a link to a moving form opens with the form still, until asked', async ({ page }) => {
    await page.goto('./?engine=jolt&display=form&motion=turn&debug');
    await expectEngineRunning(page, 'jolt');
    await expect(sway(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page).not.toHaveURL(/motion/);
    await page.waitForTimeout(1000);
    expect(await pose(page)).toEqual({ yaw: 0, lean: 0 });
    await sway(page).click();
    await expect.poll(async () => (await pose(page)).yaw).toBeGreaterThan(0.1);
  });
});

test.describe('in Spanish', () => {
  test.use({ locale: 'es-AR' });

  test('the button and its reason are translated', async ({ page }) => {
    await page.goto('./?engine=veil&display=form');
    await expectEngineRunning(page, 'veil');
    await expect(panel(page).getByRole('button', { name: 'Vaivén', exact: true })).toBeVisible();
    await expect(panel(page).locator('#motion-note')).toHaveText(
      'El maniquí todavía no se mueve con Veil',
      { useInnerText: true },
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
});

/**
 * Not a test: how fast each engine can turn the form. `MOTION_SWEEP=nedo npx playwright test
 * motion -g sweep` runs the turn at several speeds (1 is the demo's) and appends a line per run to
 * test-report/motion/sweep.txt.
 */
test.describe('sweep', () => {
  const engine = process.env.MOTION_SWEEP;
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
      test(`${engine} ${look} at ${speed ?? 'demo'}x`, async ({ page }) => {
        test.setTimeout(120_000);
        const shape = await open(page, engine!, look);
        const still = await measure(page, 1000, shape.colliders, shape);
        await page.evaluate((s) => window.cloth!.motionSpeed(s), speed);
        // How fast the clock runs: as asked, or as the engine's limit lets it.
        const limit = await page.evaluate(
          () =>
            (document.querySelector('cloth-panel') as unknown as PanelEngines).engines.find(
              (e) => e.info.id === window.cloth!.engineId(),
            )!.info.capabilities.maxTurnSpeed,
        );
        const pace = speed ?? Math.min(1, limit / TURN_PEAK_SPEED);
        await sway(page).click();
        const moving = await measure(
          page,
          ((1.25 * TURN_SECONDS) / pace + 1.5) * 1000,
          shape.colliders,
          shape,
          `${SHOTS}/sweep-${engine}-${look.replace(/\W+/g, '-')}-${speed}.png`,
        );
        await sway(page).click();
        const stopping = await measure(page, STOP_MS, shape.colliders, shape);
        await page.waitForTimeout(6000);
        const after = await measure(page, 1000, shape.colliders, shape);
        const rest = (await sampleMotion(page, 1000)).speed;
        const text = `${engine} ${look} ${speed === null ? 'demo' : `x${speed}`} (${(pace * TURN_PEAK_SPEED).toFixed(2)} rad/s): still ${line(still)} | moving ${line(moving)} | stopping ${line(stopping)} | after ${line(after)}, speed ${(rest * 100).toFixed(1)} cm/s`;
        console.log(text);
        appendFileSync(`${SHOTS}/sweep.txt`, `${text}\n`);
      });
    }
  }
});
