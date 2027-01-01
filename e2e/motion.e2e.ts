import { appendFileSync, mkdirSync } from 'node:fs';
import { devices } from '@playwright/test';
import type { ColliderSpec } from '../src/engines/types';
import {
  KNEE_BEND,
  TURN_PEAK_SPEED,
  TURN_SECONDS,
  WALK_PEAK_SPEED,
  WALK_SECONDS,
  poseCollider,
  type FormPose,
} from '../src/scene/formMotion';
import { CLIP_SECONDS } from '../src/clip';
import { garmentById } from '../src/garments/garments';
import { crossingEdges } from '../test/selfIntersection';
import { maxPenetration, readCloth, sampleMotion, stretch } from './cloth';
import {
  card,
  closeCards,
  expect,
  expectEngineRunning,
  openShare,
  openTab,
  panel,
  panelProp,
  pick,
  test,
  topBar,
  type Page,
} from './fixtures';

/** How long the cloth gets to settle on the form before it is moved, ms. */
const SETTLE_MS = 4000;
/** How long the form takes to ease to a stop (`EASE_SECONDS`), with a margin, ms. */
const STOP_MS = 2000;
/** Where the screenshots of a turning form go (git-ignored). */
const SHOTS = 'test-report/motion';
/** Walk cycles in a clip: the most whole ones that fit at the walk's own pace. */
const CLIP_WALK_CYCLES = Math.floor(CLIP_SECONDS / WALK_SECONDS);

/** The body's colliders (the floor left out: only the form moves, and jeans rest on their base). */
function body(colliders: readonly ColliderSpec[]): ColliderSpec[] {
  return colliders.filter((c) => c.type !== 'plane');
}

/** The Still option, in the Motion tab: it stops the form. */
function stand(page: Page) {
  return panel(page).getByRole('button', { name: 'Still', exact: true });
}

/** The Sway option, in the Motion tab. */
function sway(page: Page) {
  return panel(page).getByRole('button', { name: 'Sway', exact: true });
}

/** The Walk option, in the Motion tab. */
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
    fps: (document.querySelector('top-bar') as unknown as { fps: number }).fps,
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
  await openTab(page, 'Motion');
  return shape;
}

/** How far above its rest height the front neckline's middle gets over the next `ms`, meters. */
function necklineRise(page: Page, ms: number): Promise<number> {
  return page.evaluate(async (ms) => {
    const rest = window.cloth!.restPositions()!;
    // Between the straps, on the front, along the top edge.
    const front = [...Array(rest.length / 3).keys()].filter(
      (v) => Math.abs(rest[3 * v]) < 0.06 && rest[3 * v + 2] > 0.05,
    );
    const top = Math.max(...front.map((v) => rest[3 * v + 1]));
    const neckline = front.filter((v) => rest[3 * v + 1] > top - 0.05);
    let rise = -Infinity;
    const start = performance.now();
    while (performance.now() - start < ms) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const now = window.cloth!.positions();
      if (now) rise = Math.max(rise, ...neckline.map((v) => now[3 * v + 1] - rest[3 * v + 1]));
    }
    return rise;
  }, ms);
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
    await stand(page).click();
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
  test(`${engine}: a chiffon maxi stays on a turning form in the strongest breeze`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const shape = await open(page, engine, 'display=form&style=maxi&fabric=chiffon&breeze=1.5');
    await sway(page).click();
    const [moving, rise] = await Promise.all([
      measure(page, 8000, shape, `${SHOTS}/${engine}-chiffon-wind.png`),
      necklineRise(page, 8000),
    ]);
    console.log(
      `${engine} chiffon maxi, turning in the strongest breeze: ${line(moving)}, neckline up ${(rise * 100).toFixed(1)} cm`,
    );
    expect(moving.depth, 'deepest in the form (mm)').toBeLessThan(15);
    expect(moving.edge, 'worst edge').toBeLessThan(2.2);
    // Before Veil 61d6d4e it rode up around the neck, 7-11 cm; now about 1 (docs/verification.md).
    if (engine === 'veil') expect(rise, 'how far the neckline rides up (m)').toBeLessThan(0.04);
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
    await stand(page).click();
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

/** Where the mannequin's screenshots go (git-ignored). */
const MANNEQUIN_SHOTS = 'test-report/mannequin';
mkdirSync(MANNEQUIN_SHOTS, { recursive: true });

/**
 * The frame rate the panel shows after 1.5 s with nothing read back: `measure` copies the cloth out
 * of the GPU five times a second, which costs frames of its own.
 */
async function undisturbedFps(page: Page): Promise<number> {
  await page.waitForTimeout(1500);
  return panelProp<number>(page, 'fps');
}

/** The Mannequin choice of "Shown on", in the Garment tab. */
function mannequin(page: Page) {
  return panel(page).getByRole('button', { name: 'Mannequin', exact: true });
}

const MANNEQUIN_LOOKS = [
  ['slip', 'color=wine'],
  ['babydoll', 'style=babydoll&color=wine'],
  ['skirt', 'garment=skirt&fabric=satin'],
  ['jeans', 'garment=jeans'],
  ['tee', 'garment=tee'],
  ['hoodie', 'garment=hoodie'],
  ['shirt', 'garment=shirt'],
] as const;
/** On the other engines, one garment of each cut: a nightgown, the skirt, the jeans and a top. */
const OTHER_ENGINES_WEAR: readonly string[] = ['slip', 'skirt', 'jeans', 'tee'];

for (const [engine, garment, query] of (['veil', 'jolt', 'nedo'] as const).flatMap((engine) =>
  MANNEQUIN_LOOKS.filter(
    ([garment]) => engine === 'veil' || OTHER_ENGINES_WEAR.includes(garment),
  ).map(([garment, query]) => [engine, garment, query] as const),
)) {
  test(`${engine}: the mannequin stands, sways and walks in the ${garment}, the cloth clean on it`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const shape = await open(page, engine, `${query}&display=mannequin`);
    await openTab(page, 'Garment');
    await expect(mannequin(page)).toHaveAttribute('aria-pressed', 'true');
    await openTab(page, 'Motion');
    expect(await page.evaluate(() => window.cloth!.colliders().length)).toBeGreaterThan(40);
    const shot = (view: string) =>
      `${MANNEQUIN_SHOTS}/${engine === 'veil' ? '' : `${engine}-`}${garment}-${view}.png`;
    // Built around arms held out; once the cloth has settled they come down to its sides.
    const lowering = await measure(page, 3000, shape);
    expect((await pose(page)).limbs.armsDown, 'the arms are down').toBe(
      garmentById(garment === 'slip' || garment === 'babydoll' ? 'nightgown' : garment).armsDown ??
        1,
    );
    const still = await measure(page, 2000, shape);
    await page.screenshot({ path: shot('front') });
    await toTheSide(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: shot('side') });
    await toTheSide(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: shot('back') });

    await sway(page).click();
    await expect(page).toHaveURL(/display=mannequin.*motion=turn/);
    const swaying = await measure(page, 4000, shape);
    await page.screenshot({ path: shot('sway') });
    const swayFps = await undisturbedFps(page);
    await walk(page).click();
    await expect(page).toHaveURL(/display=mannequin.*motion=walk/);
    await page.waitForTimeout(STOP_MS);
    const walking = await measure(page, 4000, shape);
    await page.screenshot({ path: shot('walk-back') });
    const walkFps = await undisturbedFps(page);
    const stride = await pose(page);
    await toTheSide(page);
    const side = await measure(page, 3000, shape);
    await page.screenshot({ path: shot('walk-side') });
    await stand(page).click();
    await page.waitForTimeout(STOP_MS);
    expect(bend(await pose(page)), 'the mannequin stands straight again').toBe(0);
    await page.waitForTimeout(4000);
    const after = await measure(page, 1000, shape);
    const speed = (await sampleMotion(page, 1000)).speed;
    console.log(
      `${engine} mannequin ${garment}: arms coming down ${line(lowering)} | still ${line(still)} | sway ${line(swaying)} | walk ${line(walking)} | side ${line(side)} | after ${line(after)}, speed ${(speed * 100).toFixed(1)} cm/s | fps undisturbed: sway ${swayFps}, walk ${walkFps}`,
    );

    expect(lowering.depth, 'deepest in the mannequin as its arms come down (mm)').toBeLessThan(10);
    expect(lowering.edge, 'worst edge as its arms come down').toBeLessThan(1.6);
    expect(still.depth, 'deepest in the mannequin standing (mm)').toBeLessThan(10);
    expect(still.edge, 'worst edge standing').toBeLessThan(1.6);
    expect(bend(stride), 'the legs moved').toBeGreaterThan(0.05);
    for (const moving of [swaying, walking, side]) {
      expect(moving.depth, 'deepest in the mannequin while it moves (mm)').toBeLessThan(15);
      expect(moving.edge, 'worst edge while it moves').toBeLessThan(2.2);
    }
    if (engine === 'veil') {
      expect(swayFps, 'frames per second swaying').toBeGreaterThanOrEqual(90);
      expect(walkFps, 'frames per second walking').toBeGreaterThanOrEqual(90);
    }
    expect(after.depth, 'deepest in the mannequin at rest (mm)').toBeLessThan(10);
    expect(after.edge, 'worst edge at rest').toBeLessThan(1.6);
    expect(after.crossings, 'crossing edges at rest').toBeLessThanOrEqual(still.crossings + 10);
    expect(speed, 'mean vertex speed at rest (m/s)').toBeLessThan(0.1);
  });
}

test('the mannequin is a third choice for garments it wears, kept in the link, and has the stage to itself', async ({
  page,
}) => {
  await page.goto('./?engine=jolt&debug');
  await expectEngineRunning(page, 'jolt');
  await mannequin(page).click();
  await expect(page).toHaveURL(/display=mannequin/);
  await expectEngineRunning(page, 'jolt');
  expect(await page.evaluate(() => window.cloth!.state().display)).toBe('mannequin');
  // Movement goes on and off on the same body: the garment is not built again.
  const built = await page.evaluate(() => window.cloth!.restPositions()!.length);
  await openTab(page, 'Motion');
  await sway(page).click();
  await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
  await openTab(page, 'Garment');
  await expect(mannequin(page)).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.cloth!.restPositions()!.length)).toBe(built);
  await openTab(page, 'Motion');
  await stand(page).click();
  await expect(page).not.toHaveURL(/motion/);
  // Two garments side by side go on the dress form: two mannequins are more than a world holds.
  await openTab(page, 'Size');
  await expect(panel(page).getByText('there is room for one mannequin only')).toBeVisible();
  await panel(page)
    .getByRole('button', { name: /^Compare with / })
    .click();
  await expect(page).toHaveURL(/display=form.*compare=sizes/);
  await expect(panel(page).getByText('there is room for one mannequin only')).toHaveCount(0);
  await panel(page)
    .getByRole('button', { name: /^Compare with / })
    .click();
  // A top goes on it too, and stays on it.
  await pick(page, 'Garment', 'Skirt');
  await mannequin(page).click();
  await pick(page, 'Garment', 'T-shirt');
  await expect(page).toHaveURL(/garment=tee.*display=mannequin/);
  await expectEngineRunning(page, 'jolt');
});

test('veil: the mannequin wears the open robe over the slip, and sways in it', async ({ page }) => {
  test.setTimeout(120_000);
  const shape = await open(page, 'veil', 'display=mannequin&color=wine&robe');
  expect(await page.evaluate(() => window.cloth!.state().robe)).not.toBeNull();
  const lowering = await measure(page, 3000, shape);
  expect((await pose(page)).limbs.armsDown, 'the arms are part of the way down').toBeGreaterThan(0);
  const still = await measure(page, 2000, shape);
  await page.screenshot({ path: `${MANNEQUIN_SHOTS}/robe-front.png` });
  await toTheSide(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${MANNEQUIN_SHOTS}/robe-side.png` });
  await openTab(page, 'Motion');
  await sway(page).click();
  const swaying = await measure(page, 4000, shape);
  await page.screenshot({ path: `${MANNEQUIN_SHOTS}/robe-sway.png` });
  const swayFps = await undisturbedFps(page);
  console.log(
    `veil mannequin robe (the slip under it): arms coming down ${line(lowering)} | still ${line(still)} | sway ${line(swaying)} | fps undisturbed: sway ${swayFps}`,
  );
  for (const m of [lowering, still, swaying]) {
    expect(m.depth, 'deepest in the mannequin (mm)').toBeLessThan(10);
    expect(m.edge, 'worst edge').toBeLessThan(2.2);
  }
  expect(swayFps, 'frames per second swaying').toBeGreaterThanOrEqual(90);
});

/** Where the hem is pulled from and to, px of a 1000 x 1000 embed: about 20 cm up. */
const HEM_PULL = { from: [500, 480], to: [525, 400] } as const;

test('veil: a hoodie held by its hem keeps its sleeves while the mannequin sways', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1000, height: 1000 });
  await page.goto(
    './?embed&debug&engine=veil&garment=hoodie&color=wine&display=mannequin&motion=turn',
  );
  await expect
    .poll(() => page.evaluate(() => window.cloth?.pose()?.limbs.armsDown), { timeout: 30_000 })
    .toBe(garmentById('hoodie').armsDown);
  await page.waitForTimeout(SETTLE_MS);
  const { rest, triangles } = await readCloth(page);
  const low = Math.min(...rest!.filter((_, i) => i % 3 === 1));
  const hem = [...Array(rest!.length / 3).keys()].filter((v) => rest![3 * v + 1] < low + 0.03);
  const read = async () => {
    const p = (await readCloth(page)).positions!;
    return {
      edge: stretch(p, rest!, triangles!).max,
      crossings: crossingEdges(new Float32Array(p), new Uint32Array(triangles!)),
      lift: Math.max(...hem.map((v) => p[3 * v + 1] - rest![3 * v + 1])),
    };
  };

  const [x, y] = HEM_PULL.from;
  const [toX, toY] = HEM_PULL.to;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(toX, toY, { steps: 25 });
  // The hand stays still for a whole sway, then lets go.
  const held: Awaited<ReturnType<typeof read>>[] = [];
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1000);
    held.push(await read());
    await page.screenshot({ path: `${MANNEQUIN_SHOTS}/hoodie-held-${i + 1}s.png` });
  }
  await page.mouse.up();
  await page.waitForTimeout(3000);
  const after = await read();
  await page.screenshot({ path: `${MANNEQUIN_SHOTS}/hoodie-let-go.png` });
  const list = (k: keyof typeof after) => held.map((h) => h[k].toFixed(2)).join(' ');
  console.log(
    `veil hoodie held swaying: worst edge ${list('edge')}, crossings ${list('crossings')}, hem up ${list('lift')} m | let go: worst edge ${after.edge.toFixed(2)}, crossings ${after.crossings}`,
  );

  expect(Math.min(...held.map((h) => h.lift)), 'the hand has the hem (m up)').toBeGreaterThan(0.12);
  // A body that turns away from the hand stretches the cloth between them, to 5-6 times at the
  // farthest. An arm through its sleeve takes it past 20, and 3 times its length stays for good.
  expect(Math.max(...held.map((h) => h.edge)), 'worst edge while held').toBeLessThan(10);
  expect(after.edge, 'worst edge after letting go').toBeLessThan(2.2);
});

test('veil: the mannequin takes the fit map, Reset, a photo and an embed', async ({ page }) => {
  test.setTimeout(120_000);
  const shape = await open(page, 'veil', 'display=mannequin&color=wine');
  await page.waitForTimeout(3000);
  expect((await pose(page)).limbs.armsDown).toBe(1);
  // Reset: the arms go back out, the cloth to how it was built, and they come down again.
  await panel(page).getByRole('button', { name: 'Reset cloth' }).click();
  await expect.poll(async () => (await pose(page)).limbs.armsDown).toBe(0);
  const again = await measure(page, 7000, shape);
  expect((await pose(page)).limbs.armsDown).toBe(1);
  expect(again.depth, 'deepest in the mannequin after Reset (mm)').toBeLessThan(10);
  expect(again.edge, 'worst edge after Reset').toBeLessThan(1.6);
  // A photo.
  const downloading = page.waitForEvent('download');
  await openShare(page);
  await card(page, 'share').getByRole('button', { name: 'Save photo' }).click();
  const photo = await downloading;
  await photo.saveAs(`${MANNEQUIN_SHOTS}/photo.png`);
  await closeCards(page);
  // The fit map stays on the mannequin.
  await pick(page, 'Size', 'Fit map');
  await expect(page).toHaveURL(/display=mannequin.*fit/);
  await openTab(page, 'Garment');
  await expect(mannequin(page)).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(7000);
  await page.screenshot({ path: `${MANNEQUIN_SHOTS}/fit.png` });
  // An embed, walking.
  await page.goto('./?embed&debug&engine=veil&garment=skirt&display=mannequin&motion=walk');
  await expect
    .poll(() => page.evaluate(() => window.cloth?.pose()?.limbs.armsDown), { timeout: 30_000 })
    .toBe(1);
  expect(bend(await pose(page)), 'it walks in the embed').toBeGreaterThan(0);
  await page.screenshot({ path: `${MANNEQUIN_SHOTS}/embed.png` });
});

/** Frames per second the cloth is sampled at while a clip records (the video's own rate). */
const CLIP_SAMPLE_FPS = 30;
/** The most a joint turns from one video frame to the next in a clip: a knee, at its fastest (rad). */
const CLIP_FRAME_SWING =
  (KNEE_BEND * 2 * Math.PI * CLIP_WALK_CYCLES) / CLIP_SECONDS / CLIP_SAMPLE_FPS;

/** What a clip recorded while the form walks shows at its loop point (see `recordLoop`). */
interface ClipLoop {
  /** Samples taken, and the clip time of the first and the last, s. */
  samples: number;
  first: number;
  last: number;
  /** The largest difference of a hip or knee angle between the first and last samples, rad. */
  bend: number;
  /** How far the cloth is from its first sample at the last one, mm: mean and worst vertex. */
  jump: { mean: number; max: number };
  /** The same between one sample and the next, the largest over the clip, mm. */
  step: { mean: number; max: number };
  /** The same between the first sample and the one a whole walk cycle later, mm. */
  cycle: { mean: number; max: number };
}

/**
 * Samples the cloth and the form in the page while a clip records (from its first frame to its
 * last), and resolves with how far the last sample is from the first: the jump a viewer sees when
 * the clip loops.
 */
function recordLoop(page: Page, fps: number, cycleSeconds: number): Promise<ClipLoop> {
  return page.evaluate(
    ({ fps, cycleSeconds }) =>
      new Promise<ClipLoop>((resolve) => {
        const samples: { t: number; pose: FormPose; positions: Float32Array }[] = [];
        const apart = (a: Float32Array, b: Float32Array) => {
          let [sum, max] = [0, 0];
          for (let i = 0; i < a.length; i += 3) {
            const d = Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
            sum += d;
            max = Math.max(max, d);
          }
          return { mean: (sum / (a.length / 3)) * 1000, max: max * 1000 };
        };
        const tick = () => {
          const t = window.cloth!.clipElapsed();
          const positions = window.cloth!.positions();
          if (t === null && samples.length > 0) {
            const [first, last] = [samples[0], samples[samples.length - 1]];
            const angles = (p: FormPose) => [...p.limbs.hip, ...p.limbs.knee];
            const from = angles(first.pose);
            const step = { mean: 0, max: 0 };
            for (let i = 1; i < samples.length; i++) {
              const d = apart(samples[i - 1].positions, samples[i].positions);
              step.mean = Math.max(step.mean, d.mean);
              step.max = Math.max(step.max, d.max);
            }
            const later = samples[Math.round(cycleSeconds * fps)] ?? last;
            resolve({
              samples: samples.length,
              first: first.t,
              last: last.t,
              bend: Math.max(...angles(last.pose).map((a, i) => Math.abs(a - from[i]))),
              jump: apart(first.positions, last.positions),
              step,
              cycle: apart(first.positions, later.positions),
            });
            return;
          }
          if (t !== null && positions && Math.floor(t * fps) >= samples.length)
            samples.push({
              t,
              pose: window.cloth!.pose()!,
              positions: Float32Array.from(positions),
            });
          requestAnimationFrame(tick);
        };
        tick();
      }),
    { fps, cycleSeconds },
  );
}

test('a clip recorded while the form walks loops: the legs end where they began, the cloth near', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await open(page, 'veil', 'garment=skirt&fabric=satin&motion=walk');
  const before = await pose(page);
  const downloading = page.waitForEvent('download', { timeout: 40_000 });
  const loop = recordLoop(page, CLIP_SAMPLE_FPS, CLIP_SECONDS / CLIP_WALK_CYCLES);
  await openShare(page);
  await card(page, 'share').getByRole('button', { name: 'Record clip' }).click();
  await expect(topBar(page).getByRole('button', { name: /Recording… \d s/ })).toBeVisible();
  const measured = await loop;
  const mm = (d: { mean: number; max: number }) =>
    `mean ${d.mean.toFixed(2)} mm, worst ${d.max.toFixed(1)} mm`;
  console.log(
    `veil skirt, clip while walking: ${measured.samples} samples from ${measured.first.toFixed(3)} to ${measured.last.toFixed(3)} s; ` +
      `last frame against the first: joints ${measured.bend.toFixed(3)} rad, cloth ${mm(measured.jump)}; ` +
      `one frame to the next at most: ${mm(measured.step)}; a cycle later: ${mm(measured.cycle)}`,
  );
  await page.screenshot({ path: `${SHOTS}/veil-clip-walking.png` });
  const clip = await downloading;
  expect(clip.suggestedFilename()).toMatch(/^skirt-.*\.(mp4|webm)$/);
  // Kept next to the screenshots, to look at its join.
  await clip.saveAs(`${SHOTS}/veil-clip-walking.${clip.suggestedFilename().split('.').pop()}`);

  expect(bend(before), 'the form was walking before the clip').toBeGreaterThan(0.05);
  expect(measured.samples, 'a sample per video frame').toBeGreaterThan(
    CLIP_SECONDS * CLIP_SAMPLE_FPS - 5,
  );
  // The last frame is one video frame short of the first: the legs are a frame's swing apart, at
  // most what a knee covers at its fastest, as the clip can start anywhere in the step.
  expect(measured.bend, 'joints at the last frame against the first (rad)').toBeLessThan(
    CLIP_FRAME_SWING * 1.25,
  );
  // The cloth doesn't repeat (its folds sit a few centimeters off, which the clip's end fades
  // over), but it is in the same swing, not somewhere else.
  expect(measured.jump.mean, 'cloth at the last frame against the first, mean (mm)').toBeLessThan(
    60,
  );
});

test('Walk is offered where there are legs, one motion at a time, and a new garment starts standing', async ({
  page,
}) => {
  // A top's dress form has no legs under it: Walk takes it to the mannequin, which has.
  await page.goto('./?engine=jolt&garment=tee&debug');
  await expectEngineRunning(page, 'jolt');
  await openTab(page, 'Motion');
  await expect(sway(page)).toBeEnabled();
  await walk(page).click();
  await expect(page).toHaveURL(/garment=tee.*display=mannequin.*motion=walk/);
  await expectEngineRunning(page, 'jolt');
  await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
  await page.goto('./?engine=jolt&garment=skirt&motion=walk&debug');
  await expectEngineRunning(page, 'jolt');
  await openTab(page, 'Motion');
  await expect(walk(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
  // Another garment on the same form is built on a standing form, which then walks on.
  await pick(page, 'Garment', 'Jeans');
  await expectEngineRunning(page, 'jolt');
  await expect(page).toHaveURL(/motion=walk/);
  await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
  await openTab(page, 'Motion');
  await sway(page).click();
  await expect(walk(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/motion=turn/);
  await walk(page).click();
  await pick(page, 'Garment', 'T-shirt');
  await expect(page).not.toHaveURL(/motion/);
});

test('a nightgown walks on the dress form on legs, from the hanger too', async ({ page }) => {
  await page.goto('./?engine=jolt&debug');
  await expectEngineRunning(page, 'jolt');
  const still = (await page.evaluate(() => window.cloth!.colliders())).length;
  await openTab(page, 'Motion');
  await walk(page).click();
  await expect(page).toHaveURL(/display=form.*motion=walk|motion=walk.*display=form/);
  await expectEngineRunning(page, 'jolt');
  await expect.poll(async () => bend(await pose(page))).toBeGreaterThan(0.05);
  // The form brought its legs: 16 more capsules than the dress form's.
  const dressForm = await page.evaluate(() => window.cloth!.colliders().length);
  expect(dressForm).toBeGreaterThan(still + 16);
  await stand(page).click();
  await expect(page).not.toHaveURL(/motion/);
  await expectEngineRunning(page, 'jolt');
  expect((await pose(page)).limbs.float).toBe(0);
});

test('Sway from the hanger brings the form, works from the keyboard and ends the fit map', async ({
  page,
}) => {
  await page.goto('./?engine=jolt&debug');
  await expectEngineRunning(page, 'jolt');
  await openTab(page, 'Motion');
  await sway(page).focus();
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/display=form/);
  await expect(page).toHaveURL(/motion=turn/);
  await expectEngineRunning(page, 'jolt');
  await expect(sway(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await pose(page)).yaw).toBeGreaterThan(0.3);
  // The fit map measures against a form standing still: turning it on stops the form.
  await pick(page, 'Size', 'Fit map');
  await openTab(page, 'Motion');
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
  await stand(page).click();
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
    await openTab(page, 'Motion');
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

  test('the mannequin is called "Cuerpo entero"', async ({ page }) => {
    await page.goto('./?engine=jolt&display=mannequin');
    await expectEngineRunning(page, 'jolt');
    await expect(
      panel(page).getByRole('button', { name: 'Cuerpo entero', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('the button is translated', async ({ page }) => {
    await page.goto('./?engine=veil&display=form');
    await expectEngineRunning(page, 'veil');
    await panel(page).getByRole('tab', { name: 'Mover', exact: true }).click();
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
    await openTab(page, 'Motion');
    await expect(sway(page)).toBeInViewport({ ratio: 1 });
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
    await openTab(page, 'Motion');
    await expect(walk(page)).toBeInViewport({ ratio: 1 });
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
        await stand(page).click();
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
