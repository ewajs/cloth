import { mkdir, writeFile } from 'node:fs/promises';
import { crossingEdges, crossingPairs } from '../test/selfIntersection';
import { readCloth, sampleMotion, stretch } from './cloth';
import { expect, expectEngineRunning, panel, panelProp, test, type Page } from './fixtures';

// Evidence for the Veil decision gate (docs/veil-gate.md), not a check: screenshots, clips, fps
// and breeze sway into test-report/veil-gate/. Run one part at a time on a Mac with a GPU:
//   VEIL_EVIDENCE=fps|sway|shots|clips npx playwright test e2e/veil-evidence.e2e.ts --project webgpu
const PART = process.env.VEIL_EVIDENCE ?? '';
const OUT = process.env.VEIL_OUT ?? 'test-report/veil-gate';

/** The garments the gate looks at, as URL queries. */
const LOOKS = {
  'slip-hanger': 'display=hanger',
  'chiffon-maxi-hanger': 'display=hanger&style=maxi&fabric=chiffon',
  'hoodie-hanger': 'garment=hoodie&display=hanger',
  'shirt-hanger': 'garment=shirt&display=hanger',
  jeans: 'garment=jeans',
  'slip-form': 'display=form',
  'satin-shirt-hanger': 'garment=shirt&display=hanger&fabric=satin',
  'satin-maxi-hanger': 'display=hanger&style=maxi&fabric=satin',
  'lace-maxi-hanger': 'display=hanger&style=maxi&fabric=lace',
} as const;
type Look = keyof typeof LOOKS;

test.use({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
test.describe.configure({ timeout: 240_000 });

/** A stat from the `?debug` overlay, e.g. `pixel ratio`. */
const stat = (page: Page, label: string) =>
  page.evaluate(
    (label) =>
      (
        document.querySelector('debug-overlay') as unknown as {
          stats: readonly { label: string; value: string }[];
        }
      ).stats.find((s) => s.label === label)?.value ?? '',
    label,
  );

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function breeze(page: Page): Promise<void> {
  await panel(page).getByRole('button', { name: 'Breeze', exact: true }).click();
}

/** Pulls the cloth at screen point (x, y) sideways and back over `ms`, then lets go. */
async function drag(page: Page, x: number, y: number, ms = 1500): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  const steps = 30;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(x + 140 * Math.sin(Math.PI * t), y - 60 * Math.sin(Math.PI * t));
    await page.waitForTimeout(ms / steps);
  }
  await page.mouse.up();
}

/**
 * A point to pull on the garment on the left: the front vertex nearest the camera a little above
 * the hem (the camera looks from +z), on screen in CSS pixels.
 */
async function grabPoint(page: Page): Promise<[number, number]> {
  const point = await page.evaluate(() => {
    const api = window.cloth!;
    const p = api.positions()!;
    let low = Infinity;
    for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]);
    let best = 0;
    for (let i = 0; i < p.length / 3; i++) {
      if (p[3 * i + 1] < low + 0.2 && p[3 * i + 1] > low + 0.08 && p[3 * i + 2] > p[3 * best + 2])
        best = i;
    }
    return api.screenPoint(best);
  });
  return point!;
}

test.describe('fps', () => {
  test.skip(PART !== 'fps', 'VEIL_EVIDENCE=fps');
  const FPS_LOOKS = { ...LOOKS, 'shirt-form': 'garment=shirt&display=form' };
  const RUNS = [
    ['veil', ''],
    ['veil', '&veilUntangle=0'],
    ['jolt', ''],
    ['nedo', ''],
  ].filter(([engine]) => (process.env.VEIL_FPS_ENGINES ?? 'veil,jolt,nedo').includes(engine));
  for (const [look, query] of Object.entries(FPS_LOOKS)) {
    test(`fps per engine at pixel ratio 2, ${look}`, async ({ page }) => {
      const rows: string[] = [];
      for (const [engine, knobs] of RUNS) {
        for (const windy of [false, true]) {
          await page.goto(`./?engine=${engine}&${query}${knobs}&debug`);
          await expectEngineRunning(page, engine);
          if (windy) await breeze(page);
          await page.waitForTimeout(8000);
          const fps: number[] = [];
          const gpu: number[] = [];
          for (let i = 0; i < 10; i++) {
            fps.push((await panelProp<number | null>(page, 'fps')) ?? 0);
            const ms = parseFloat(await stat(page, 'step (GPU)'));
            if (Number.isFinite(ms)) gpu.push(ms);
            await page.waitForTimeout(500);
          }
          const gpuMs = gpu.length > 0 ? `${median(gpu).toFixed(2)} ms` : '-';
          const row = `| ${look}${windy ? ', breeze' : ''} | ${engine}${knobs ? ' (untangle off)' : ''} | ${median(fps)} | ${gpuMs} | ${await stat(page, 'pixel ratio')} | ${await stat(page, 'vertices')} |`;
          console.log(row);
          rows.push(row);
        }
      }
      await mkdir(`${OUT}/fps`, { recursive: true });
      await writeFile(`${OUT}/fps/${look}.md`, rows.join('\n') + '\n');
    });
  }
});

test.describe('sway', () => {
  test.skip(PART !== 'sway', 'VEIL_EVIDENCE=sway');
  test('breeze sway per engine', async ({ page }) => {
    const rows: string[] = [];
    for (const look of ['slip-hanger', 'slip-form', 'chiffon-maxi-hanger'] as const) {
      for (const engine of ['veil', 'jolt', 'nedo']) {
        await page.goto(`./?engine=${engine}&${LOOKS[look]}&debug`);
        await expectEngineRunning(page, engine);
        await page.waitForTimeout(8000);
        const still = await sampleMotion(page, 1000);
        const [x0, z0] = still.centers.at(-1)!;
        await breeze(page);
        const windy = await sampleMotion(page, 8000);
        const sway = windy.centers.map(([x, z]) => Math.hypot(x - x0, z - z0));
        const row = `${look} ${engine}: max ${(Math.max(...sway) * 100).toFixed(1)} cm, mean ${((sway.reduce((a, b) => a + b, 0) / sway.length) * 100).toFixed(1)} cm, speed ${(windy.speed * 100).toFixed(1)} cm/s`;
        console.log(row);
        rows.push(row);
      }
    }
    await mkdir(OUT, { recursive: true });
    await writeFile(`${OUT}/sway.txt`, rows.join('\n') + '\n');
  });
});

test.describe('shots', () => {
  test.skip(PART !== 'shots', 'VEIL_EVIDENCE=shots');
  // VEIL_LOOKS=slip-hanger,slip-form shoots only those.
  const only = process.env.VEIL_LOOKS?.split(',');
  for (const vs of ['jolt', 'nedo'] as const) {
    for (const look of (Object.keys(LOOKS) as Look[]).filter((l) => !only || only.includes(l))) {
      test(`veil vs ${vs}, ${look}`, async ({ page }) => {
        await mkdir(`${OUT}/shots`, { recursive: true });
        const name = (state: string) => `${OUT}/shots/${look}-veil-vs-${vs}-${state}.png`;
        await page.goto(`./?engine=veil&${LOOKS[look]}&compare&vs=${vs}&debug`);
        await expectEngineRunning(page, 'veil');
        await expect.poll(() => page.evaluate(() => window.cloth!.partnerEngineId())).toBe(vs);
        await page.waitForTimeout(9000);
        await page.screenshot({ path: name('rest') });
        // Mid-pull, then shortly after letting go.
        const [x, y] = await grabPoint(page);
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= 20; i++) await page.mouse.move(x + i * 7, y - i * 3);
        await page.waitForTimeout(600);
        await page.screenshot({ path: name('dragged') });
        await page.mouse.up();
        await page.waitForTimeout(5000);
        await breeze(page);
        for (const at of [4, 7]) {
          await page.waitForTimeout(at === 4 ? 4000 : 3000);
          await page.screenshot({ path: name(`breeze-${at}s`) });
        }
      });
    }
  }
});

test.describe('variants', () => {
  test.skip(PART !== 'variants', 'VEIL_EVIDENCE=variants');
  const VARIANTS = {
    default: '',
    mesh: '&veilBending=mesh',
    'bend-x10': '&veilBendScale=10',
    'bend-x30': '&veilBendScale=30',
    'mesh-bend-x10': '&veilBending=mesh&veilBendScale=10',
  } as const;
  for (const look of ['slip-hanger', 'slip-form', 'shirt-hanger'] as const) {
    test(`veil variants, ${look}`, async ({ page }) => {
      await mkdir(`${OUT}/variants`, { recursive: true });
      for (const [name, query] of Object.entries(VARIANTS)) {
        await page.goto(`./?engine=veil&${LOOKS[look]}${query}&debug`);
        await expectEngineRunning(page, 'veil');
        await page.waitForTimeout(8000);
        await page.screenshot({ path: `${OUT}/variants/${look}-${name}.png` });
      }
    });
  }
});

test.describe('tops', () => {
  test.skip(PART !== 'tops', 'VEIL_EVIDENCE=tops');
  const TOPS = {
    'shirt-hanger': 'garment=shirt&display=hanger',
    'hoodie-hanger': 'garment=hoodie&display=hanger',
    'shirt-form': 'garment=shirt&display=form',
    'hoodie-form': 'garment=hoodie&display=form',
  } as const;
  const VARIANTS = {
    untangle: '',
    'no-untangle': '&veilUntangle=0',
  } as const;
  for (const [look, query] of Object.entries(TOPS)) {
    test(`structured parts, ${look}`, async ({ page }) => {
      await mkdir(`${OUT}/tops`, { recursive: true });
      const rows: string[] = [];
      for (const [variant, knobs] of Object.entries(VARIANTS)) {
        // Single stage for the fps, then Veil vs Jolt for the picture.
        await page.goto(`./?engine=veil&${query}${knobs}&debug`);
        await expectEngineRunning(page, 'veil');
        await page.waitForTimeout(8000);
        const fps: number[] = [];
        for (let i = 0; i < 10; i++) {
          fps.push((await panelProp<number | null>(page, 'fps')) ?? 0);
          await page.waitForTimeout(500);
        }
        await page.screenshot({ path: `${OUT}/tops/${look}-veil-${variant}.png` });
        await page.goto(`./?engine=veil&${query}${knobs}&compare&vs=jolt&debug`);
        await expect.poll(() => page.evaluate(() => window.cloth?.partnerEngineId())).toBe('jolt');
        await page.waitForTimeout(9000);
        await page.screenshot({ path: `${OUT}/tops/${look}-veil-vs-jolt-${variant}.png` });
        const row = `| ${look} | ${variant} | ${median(fps)} | ${await stat(page, 'fps')} |`;
        console.log(row);
        rows.push(row);
      }
      await writeFile(`${OUT}/tops/${look}-fps.md`, rows.join('\n') + '\n');
    });
  }
});

test.describe('backs', () => {
  test.skip(PART !== 'backs', 'VEIL_EVIDENCE=backs');
  const LOOKS_BACK = {
    'hoodie-hanger': 'garment=hoodie&display=hanger',
    'hoodie-form': 'garment=hoodie&display=form',
    'shirt-hanger': 'garment=shirt&display=hanger',
  } as const;
  const VARIANTS = {
    untangle: '',
    'no-untangle': '&veilUntangle=0',
  } as const;
  for (const [look, query] of Object.entries(LOOKS_BACK)) {
    test(`structured parts from behind, ${look}`, async ({ page }) => {
      await mkdir(`${OUT}/tops`, { recursive: true });
      for (const engine of ['veil', 'jolt']) {
        for (const [variant, knobs] of Object.entries(engine === 'veil' ? VARIANTS : { ref: '' })) {
          await page.goto(`./?engine=${engine}&${query}${knobs}&debug`);
          await expectEngineRunning(page, engine);
          await page.waitForTimeout(8000);
          // Orbit by dragging the empty studio, left of the garment: three quarters from behind.
          await page.mouse.move(120, 450);
          await page.mouse.down();
          for (let i = 1; i <= 30; i++) await page.mouse.move(120 + i * 20, 450);
          await page.mouse.up();
          await page.waitForTimeout(1500);
          await page.screenshot({ path: `${OUT}/tops/${look}-back-${engine}-${variant}.png` });
        }
      }
    });
  }
});

test.describe('probe', () => {
  test.skip(PART !== 'probe', 'VEIL_EVIDENCE=probe');
  const KNOBS = (process.env.VEIL_KNOBS ?? '').split(',');
  for (const knobs of KNOBS) {
    test(`self-collision probe ${knobs || 'default'}`, async ({ page }) => {
      const q = knobs ? `&${knobs}` : '';
      // A hung slip must come to rest.
      await page.goto(`./?engine=veil&display=hanger${q}&debug`);
      await expectEngineRunning(page, 'veil');
      await page.waitForTimeout(10_000);
      const still = await sampleMotion(page, 2000);
      console.log(
        `${knobs}: slip hanger bounce ${(still.bounce * 100).toFixed(2)} cm, speed ${(still.speed * 100).toFixed(1)} cm/s`,
      );
      for (const [garment, fabric] of [
        ['hoodie', 'fleece'],
        ['tee', 'jersey'],
        ['shirt', 'cotton'],
      ] as const) {
        await page.goto(
          `./?engine=veil&garment=${garment}&display=hanger&fabric=${fabric}${q}&debug`,
        );
        await expectEngineRunning(page, 'veil');
        await page.waitForTimeout(5000);
        const rest = await readCloth(page);
        const tri = new Uint32Array(rest.triangles!);
        const cut = crossingEdges(new Float32Array(rest.rest!), tri);
        const atRest = crossingEdges(new Float32Array(rest.positions!), tri) - cut;
        const sRest = stretch(rest.positions!, rest.rest!, rest.triangles!).max;
        // The physics check's pull: the hem to the side, quickly, then let go.
        await page.mouse.move(700, 560);
        await page.mouse.down();
        for (let i = 1; i <= 15; i++) await page.mouse.move(700 + i * 10, 560 - i * 3);
        await page.mouse.up();
        await page.waitForTimeout(2000);
        const pulled = await readCloth(page);
        const afterPull = crossingEdges(new Float32Array(pulled.positions!), tri) - cut;
        console.log(`${knobs}: ${garment} hanger: crossings 2 s after the pull ${afterPull}`);
        await breeze(page);
        await page.waitForTimeout(4000);
        const windy = await readCloth(page);
        const blown = crossingEdges(new Float32Array(windy.positions!), tri) - cut;
        const sWind = stretch(windy.positions!, windy.rest!, windy.triangles!).max;
        console.log(
          `${knobs}: ${garment} hanger: crossings rest ${atRest}, breeze ${blown}; worst edge rest ${sRest.toFixed(2)}, breeze ${sWind.toFixed(2)}`,
        );
      }
    });
  }
});

/**
 * Worst edge stretch, sampled in the page every few frames for `ms`: the worst ratio and its edge,
 * and the first sample over 2x. Times are seconds since navigation; frames count animation frames.
 */
function watchStretch(page: Page, ms: number) {
  return page.evaluate(async (ms) => {
    const api = window.cloth!;
    const rest = api.restPositions()!;
    const tri = api.triangles()!;
    const len = (p: number[], i: number, j: number) =>
      Math.hypot(p[3 * i] - p[3 * j], p[3 * i + 1] - p[3 * j + 1], p[3 * i + 2] - p[3 * j + 2]);
    const w = window as unknown as { veilFrames: number };
    interface Hit {
      a: number;
      b: number;
      restLength: number;
      ratio: number;
      s: number;
      frame: number;
    }
    let worst: Hit | null = null;
    let first: Hit | null = null;
    const series: [number, number][] = [];
    const end = performance.now() + ms;
    let last = '';
    while (performance.now() < end) {
      await new Promise((r) => requestAnimationFrame(r));
      const p = api.positions();
      if (!p) continue;
      const sig = `${p[0]},${p[1]},${p[p.length - 1]}`;
      if (sig === last) continue;
      last = sig;
      let best: Hit | null = null;
      for (let t = 0; t < tri.length; t += 3)
        for (let e = 0; e < 3; e++) {
          const a = tri[t + e];
          const b = tri[t + ((e + 1) % 3)];
          const r0 = len(rest, a, b);
          const ratio = len(p, a, b) / r0;
          if (!best || ratio > best.ratio)
            best = {
              a,
              b,
              restLength: r0,
              ratio,
              s: performance.now() / 1000,
              frame: w.veilFrames,
            };
        }
      if (!best) continue;
      series.push([+best.s.toFixed(2), +best.ratio.toFixed(3)]);
      if (!worst || best.ratio > worst.ratio) worst = best;
      if (!first && best.ratio > 2) first = best;
    }
    return { worst, firstOver2: first, series };
  }, ms);
}

/** The part (and front/back at rest) of vertex `v`, from the builder's `topParts`. */
function region(parts: [string, number][] | undefined, rest: number[], v: number): string {
  if (!parts) return rest[3 * v + 2] >= 0 ? 'front' : 'back';
  let name = parts[0][0];
  for (const [n, start] of parts) if (v >= start) name = n;
  return `${name} ${rest[3 * v + 2] >= 0 ? 'front' : 'back'}`;
}

test.describe('dump', () => {
  test.skip(PART !== 'dump', 'VEIL_EVIDENCE=dump');
  test.describe.configure({ timeout: 300_000 });
  const DUMPS = [
    { garment: 'hoodie', fabric: 'fleece', size: 's', file: 'hoodie-veil-spec.json' },
    { garment: 'shirt', fabric: 'chiffon', size: 'xs', file: 'chiffon-shirt-xs-veil-spec.json' },
    { garment: 'tee', fabric: 'jersey', size: 's', file: 'jersey-tee-veil-spec.json' },
    { garment: 'tee', fabric: 'cotton', size: 'xl', file: 'cotton-tee-xl-veil-spec.json' },
    { garment: 'shirt', fabric: 'cotton', size: 's', file: 'cotton-shirt-veil-spec.json' },
    {
      garment: 'nightgown&style=maxi',
      fabric: 'chiffon',
      size: 's',
      file: 'chiffon-maxi-veil-spec.json',
    },
    {
      garment: 'tee&style=fitted',
      fabric: 'jersey',
      size: 's',
      file: 'fitted-tee-veil-spec.json',
    },
  ].filter((d) => !process.env.VEIL_DUMP_ONLY || d.file.startsWith(process.env.VEIL_DUMP_ONLY));
  const SAMPLE_MS = 12_000;
  const DIR = process.env.VEIL_DUMP_DIR ?? 'test-report';
  for (const look of DUMPS) {
    test(`veil spec dump, ${look.garment} ${look.fabric} ${look.size}`, async ({ page }) => {
      await page.addInitScript(() => {
        const w = window as unknown as { veilFrames: number };
        w.veilFrames = 0;
        const tick = () => {
          w.veilFrames++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      const knobs = process.env.VEIL_KNOBS ?? '';
      const url = `./?engine=veil&garment=${look.garment}&display=hanger&fabric=${look.fabric}&size=${look.size}&debug&dumpVeil${knobs ? `&${knobs}` : ''}`;
      // Breeze off, no drag: from load.
      await page.goto(url);
      await expectEngineRunning(page, 'veil');
      const still = await watchStretch(page, SAMPLE_MS);
      const dump = await page.evaluate(
        () => (window as unknown as { veilDump: Record<string, unknown> }).veilDump,
      );
      const reading = await readCloth(page);
      const parts = await page.evaluate(
        () => (globalThis as unknown as { topParts: [string, number][] }).topParts,
      );
      const tri = new Uint32Array(reading.triangles!);
      const key = (c: { a: number; b: number; t: number }) => `${c.a},${c.b},${c.t}`;
      const sewn = new Set(crossingPairs(new Float32Array(reading.rest!), tri).map(key));
      const pairs = crossingPairs(new Float32Array(reading.positions!), tri).filter(
        (c) => !sewn.has(key(c)),
      );
      const regions: Record<string, number> = {};
      for (const c of pairs) {
        const name = `edge ${region(parts, reading.rest!, c.a)} x triangle ${region(parts, reading.rest!, tri[c.t])}`;
        regions[name] = (regions[name] ?? 0) + 1;
      }
      // Breeze on from load, no drag.
      await page.goto(url);
      await expectEngineRunning(page, 'veil');
      await breeze(page);
      const winds: unknown[] = [];
      const [windy] = await Promise.all([
        watchStretch(page, SAMPLE_MS),
        (async () => {
          for (let i = 0; i < 6; i++) {
            await page.waitForTimeout(2000);
            winds.push(
              await page.evaluate(
                () => (window as unknown as { veilDump: { wind: unknown } }).veilDump.wind,
              ),
            );
          }
        })(),
      ]);
      const blownReading = await readCloth(page);
      const blown = crossingPairs(new Float32Array(blownReading.positions!), tri).filter(
        (c) => !sewn.has(key(c)),
      ).length;
      // A quick pull from load: 4 s to settle, one 0.4 s tug, then 8 s to recover.
      await page.goto(url);
      await expectEngineRunning(page, 'veil');
      await page.waitForTimeout(4000);
      const [gx, gy] = await grabPoint(page);
      const [pulled] = await Promise.all([watchStretch(page, 8400), drag(page, gx, gy, 400)]);
      const pulledReading = await readCloth(page);
      const pulledCrossings = crossingPairs(new Float32Array(pulledReading.positions!), tri).filter(
        (c) => !sewn.has(key(c)),
      ).length;
      const { wind, ...given } = dump;
      const out = {
        url,
        note: 'No drag in either run. s: seconds since navigation; frame: animation frames since navigation. series: [s, worst edge ratio] per CPU snapshot (every 4 frames).',
        ...given,
        windWithBreezeOff: wind,
        windWithBreezeOnEvery2s: winds,
        parts,
        stretchBreezeOff: still,
        stretchBreezeOn: windy,
        crossingsAfter12sBreezeOn: blown,
        stretchQuickPull: pulled,
        crossingsAfterQuickPull: pulledCrossings,
        crossingsAfter12sBreezeOff: {
          count: pairs.length,
          sewnIntoRestShape: sewn.size,
          byRegion: regions,
          pairs: pairs.map((c) => ({
            edge: [c.a, c.b],
            triangle: [tri[c.t], tri[c.t + 1], tri[c.t + 2]],
          })),
        },
      };
      await mkdir(DIR, { recursive: true });
      await writeFile(`${DIR}/${look.file}`, JSON.stringify(out));
      console.log(
        `${look.garment} ${look.fabric} ${look.size} ${knobs}: worst off ${JSON.stringify(still.worst)} first>2 ${JSON.stringify(still.firstOver2)}; on ${JSON.stringify(windy.worst)} first>2 ${JSON.stringify(windy.firstOver2)}; crossings ${pairs.length}, in the breeze ${blown}; pull ${JSON.stringify(pulled.worst)} crossings ${pulledCrossings}; ${JSON.stringify(regions)}`,
      );
    });
  }
});

test.describe('clips', () => {
  test.skip(PART !== 'clips', 'VEIL_EVIDENCE=clips');
  const CLIPS: readonly (readonly [Look, 'rest' | 'dragged' | 'breeze'])[] = [
    ['slip-hanger', 'rest'],
    ['slip-hanger', 'dragged'],
    ['slip-hanger', 'breeze'],
    ['chiffon-maxi-hanger', 'breeze'],
    ['slip-form', 'breeze'],
    ['jeans', 'dragged'],
  ];
  for (const vs of ['jolt', 'nedo'] as const) {
    for (const [look, state] of CLIPS) {
      test(`clip: veil vs ${vs}, ${look}, ${state}`, async ({ page }) => {
        await mkdir(`${OUT}/clips`, { recursive: true });
        await page.goto(`./?engine=veil&${LOOKS[look]}&compare&vs=${vs}&debug`);
        await expectEngineRunning(page, 'veil');
        await page.waitForTimeout(8000);
        if (state === 'breeze') {
          await breeze(page);
          await page.waitForTimeout(3000);
        }
        const downloading = page.waitForEvent('download', { timeout: 60_000 });
        await panel(page).getByRole('button', { name: 'Record clip' }).click();
        if (state === 'dragged') {
          const [x, y] = await grabPoint(page);
          await page.waitForTimeout(500);
          await drag(page, x, y);
          await page.waitForTimeout(1500);
          await drag(page, x, y);
        }
        const clip = await downloading;
        const ext = clip.suggestedFilename().split('.').at(-1);
        await clip.saveAs(`${OUT}/clips/${look}-veil-vs-${vs}-${state}.${ext}`);
      });
    }
  }
});

test.describe('first-cross', () => {
  test.skip(PART !== 'first-cross', 'VEIL_EVIDENCE=first-cross');
  test.describe.configure({ timeout: 120_000 });
  const TEES = [
    { fabric: 'jersey', size: 's', file: 'jersey-tee' },
    { fabric: 'cotton', size: 'xl', file: 'cotton-tee-xl' },
  ];
  const DIR = `${OUT}/first-cross`;
  for (const tee of TEES) {
    test(`first sleeve-body crossings, ${tee.file}`, async ({ page }) => {
      const knobs = process.env.VEIL_KNOBS ?? '';
      const url = `./?engine=veil&garment=tee&display=hanger&fabric=${tee.fabric}&size=${tee.size}&debug&dumpVeil${knobs ? `&${knobs}` : ''}`;
      await page.goto(url);
      await expectEngineRunning(page, 'veil');
      const start = Date.now();
      const parts = await page.evaluate(
        () => (globalThis as unknown as { topParts: [string, number][] }).topParts,
      );
      const first = await readCloth(page);
      const rest = first.rest!;
      const tri = new Uint32Array(first.triangles!);
      const key = (c: { a: number; b: number; t: number }) => `${c.a},${c.b},${c.t}`;
      const sewn = new Set(crossingPairs(new Float32Array(rest), tri).map(key));
      const part = (v: number) => region(parts, rest, v).split(' ')[0];
      const history: [number, number][] = [];
      let previous: number[] | null = null;
      while (Date.now() - start < 12_000) {
        const reading = await readCloth(page);
        const pairs = crossingPairs(new Float32Array(reading.positions!), tri).filter(
          (c) =>
            !sewn.has(key(c)) &&
            new Set([part(c.a), part(tri[c.t])]).has('body') &&
            new Set([part(c.a), part(tri[c.t])]).has('sleeve'),
        );
        const s = (Date.now() - start) / 1000;
        history.push([s, pairs.length]);
        if (pairs.length > 10) {
          const dump = await page.evaluate(
            () => (window as unknown as { veilDump: Record<string, unknown> }).veilDump,
          );
          await mkdir(DIR, { recursive: true });
          await writeFile(
            `${DIR}/${tee.file}.json`,
            JSON.stringify({
              url,
              note: 's: seconds since the engine ran. positions: the snapshot where sleeve-body crossings first passed 10; previousPositions: the snapshot before it.',
              ...dump,
              parts,
              s,
              history,
              positions: reading.positions,
              previousPositions: previous,
              pairs: pairs.map((c) => ({
                edge: [c.a, c.b],
                triangle: [tri[c.t], tri[c.t + 1], tri[c.t + 2]],
              })),
            }),
          );
          console.log(
            `${tee.file}: ${pairs.length} sleeve-body crossings at ${s.toFixed(2)} s; ${JSON.stringify(history.slice(-5))}`,
          );
          return;
        }
        previous = reading.positions!;
        await page.waitForTimeout(50);
      }
      console.log(`${tee.file}: never above 10 in 12 s; ${JSON.stringify(history.slice(-5))}`);
    });
  }
});

test.describe('grab', () => {
  test.skip(PART !== 'grab', 'VEIL_EVIDENCE=grab');
  test.describe.configure({ timeout: 120_000 });
  // VEIL_GRAB_VARIANTS=floor compares the bending floor on and off instead of untangling.
  const VARIANTS =
    process.env.VEIL_GRAB_VARIANTS === 'floor'
      ? {
          'floor-radius-0.05': '',
          'floor-radius-0.03': '&veilGrabRadius=0.03',
          'no-floor-radius-0.05': '&veilBendFloor=0',
          'no-floor-radius-0.03': '&veilGrabRadius=0.03&veilBendFloor=0',
        }
      : {
          'radius-0.05': '',
          'radius-0.03': '&veilGrabRadius=0.03',
          'radius-0.05-untangle-off': '&veilUntangle=0',
          'radius-0.03-untangle-off': '&veilGrabRadius=0.03&veilUntangle=0',
        };
  const DIR = `${OUT}/grab`;
  for (const [name, knobs] of Object.entries(VARIANTS)) {
    test(`grab lump, slip on the hanger, ${name}`, async ({ page }) => {
      await mkdir(DIR, { recursive: true });
      const url = `./?engine=veil&display=hanger&debug&dumpVeil${knobs}`;
      await page.goto(url);
      await expectEngineRunning(page, 'veil');
      await page.waitForTimeout(9000);
      const rest = await readCloth(page);
      const tri = new Uint32Array(rest.triangles!);
      const restPositions = new Float32Array(rest.rest!);
      const sewn = new Set(crossingPairs(restPositions, tri).map((c) => `${c.a},${c.b},${c.t}`));
      // The same pull as the gate's shots: the front vertex nearest the camera a little above the
      // hem, 20 pointer moves of (+7, -3) CSS px with no wait between them, then held 600 ms.
      // VEIL_GRAB_VERTEX=1745 pulls the same vertex in every run, wherever it is on screen.
      const fixed = Number(process.env.VEIL_GRAB_VERTEX ?? 'NaN');
      const [x, y] = Number.isInteger(fixed)
        ? (await page.evaluate((v) => window.cloth!.screenPoint(v), fixed))!
        : await grabPoint(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      const t0 = Date.now();
      for (let i = 1; i <= 20; i++) await page.mouse.move(x + i * 7, y - i * 3);
      const moved = Date.now() - t0;
      const samples: {
        msSincePress: number;
        crossings: number;
        worstStretch: number;
        positions: number[];
        gpu: string;
      }[] = [];
      while (Date.now() - t0 < moved + 600) {
        const reading = await readCloth(page);
        const p = new Float32Array(reading.positions!);
        const crossings = crossingPairs(p, tri).filter(
          (c) => !sewn.has(`${c.a},${c.b},${c.t}`),
        ).length;
        samples.push({
          msSincePress: Date.now() - t0,
          crossings,
          worstStretch: stretch(reading.positions!, reading.rest!, reading.triangles!).max,
          positions: reading.positions!,
          gpu: await stat(page, 'step (GPU)'),
        });
      }
      await page.screenshot({ path: `${DIR}/slip-hanger-${name}-held.png` });
      await page.mouse.up();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${DIR}/slip-hanger-${name}-released.png` });
      const after = await readCloth(page);
      const crossingsAfter = crossingPairs(new Float32Array(after.positions!), tri).filter(
        (c) => !sewn.has(`${c.a},${c.b},${c.t}`),
      ).length;
      const dump = await page.evaluate(
        () => (window as unknown as { veilDump: Record<string, unknown> }).veilDump,
      );
      const worst = samples.reduce((a, b) => (b.crossings > a.crossings ? b : a), samples[0]);
      const early = samples.find((s) => s.msSincePress > moved + 50) ?? samples[0];
      const { grabs, ...given } = dump as { grabs?: unknown[] } & Record<string, unknown>;
      await writeFile(
        `${DIR}/slip-hanger-${name}.json`,
        JSON.stringify({
          url,
          note: 'Positions are CPU snapshots (every 4 frames). msSincePress: since the pointer went down; the 20 moves took movedMs. early: the first snapshot 50 ms into the hold; worst: the snapshot with the most crossings beyond the rest shape own, while held.',
          ...given,
          grabCalls: grabs,
          movedMs: moved,
          restPositions: rest.positions,
          early,
          worst,
          series: samples.map(({ msSincePress, crossings, worstStretch, gpu }) => ({
            msSincePress,
            crossings,
            worstStretch,
            gpu,
          })),
          crossingsAfterRelease1500ms: crossingsAfter,
        }),
      );
      console.log(
        `${name}: moves ${moved} ms; held crossings max ${worst.crossings} at ${worst.msSincePress} ms (stretch ${worst.worstStretch.toFixed(2)}); early ${early.crossings} at ${early.msSincePress} ms; after release ${crossingsAfter}; gpu ${samples.map((s) => s.gpu).join(' ')}`,
      );
    });
  }
});
