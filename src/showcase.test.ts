import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import type { ClothEngine, EngineContext, EngineFactory } from './engines/types';
import { styleById } from './garments/styles';
import { createDisplays } from './scene/displays';
import { DROP_HEIGHT } from './opening';
import { Showcase, type GarmentLook } from './showcase';

/** A promise the test settles by hand. */
function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeEngine(id: string): ClothEngine {
  return {
    info: {
      id,
      capabilities: { selfCollision: false, evenEdges: true, motion: false },
    } as ClothEngine['info'],
    addCloth: vi.fn(() => ({ id: 1 })),
    removeCloth: vi.fn(),
    addCollider: vi.fn(() => ({ id: 0 })),
    moveCollider: vi.fn(),
    movePins: vi.fn(),
    step: vi.fn(),
    latestPositions: () => null,
    grab: vi.fn(),
    moveGrab: vi.fn(),
    release: vi.fn(),
    reset: vi.fn(),
    setWind: vi.fn(),
    dispose: vi.fn(),
  };
}

function fakeFactory(engine: ClothEngine, create?: () => Promise<ClothEngine>): EngineFactory {
  return {
    info: engine.info,
    isSupported: () => true,
    create: create ?? (() => Promise.resolve(engine)),
  };
}

/** A showcase whose renderer compiles only when the test says so. */
function setup() {
  let compile = deferred();
  const ctx = {
    renderer: { compileAsync: () => compile.promise },
  } as unknown as EngineContext;
  const display = createDisplays()[0];
  const showcase = new Showcase(ctx, new THREE.Scene(), new THREE.PerspectiveCamera(), display, {
    garment: 'nightgown',
    style: 'slip',
    teeStyle: 'oversized',
    fabric: 'satin',
    color: '#ffffff',
    print: 'none',
  });
  const vertices = () => (showcase.snapshot()?.spec.positions.length ?? 0) / 3;
  const verticesOf = (style: 'slip' | 'babydoll') =>
    display.buildGarment('nightgown', styleById(style).params).positions.length / 3;
  return {
    showcase,
    vertices,
    verticesOf,
    /** Settles the pending compile; the next one waits again. */
    finishCompile: (err?: Error) => {
      const current = compile;
      compile = deferred();
      if (err) current.reject(err);
      else current.resolve();
    },
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Showcase', () => {
  it('gives an engine its finer mesh in the fabrics it asks one for, and only those', async () => {
    const { showcase, vertices, verticesOf, finishCompile } = setup();
    const { info, ...engine } = fakeEngine('fine');
    const capabilities = { ...info.capabilities, meshDetail: { chiffon: 1.35 } };
    const loading = showcase.useEngine(fakeFactory({ ...engine, info: { ...info, capabilities } }));
    await tick();
    finishCompile();
    await loading;
    expect(vertices()).toBe(verticesOf('slip'));
    showcase.setLook({
      garment: 'nightgown',
      style: 'slip',
      teeStyle: 'oversized',
      fabric: 'chiffon',
      color: '#ffffff',
      print: 'none',
    });
    expect(vertices()).toBeGreaterThan(1.6 * verticesOf('slip'));
  });

  it('ends up with a style picked while the new engine was compiling', async () => {
    const { showcase, vertices, verticesOf, finishCompile } = setup();
    const loading = showcase.useEngine(fakeFactory(fakeEngine('a')));
    await tick(); // create() resolved; the garment is built and compiling
    showcase.setLook({
      garment: 'nightgown',
      style: 'babydoll',
      teeStyle: 'oversized',
      fabric: 'satin',
      print: 'none',
      color: '#efe7dc',
    });
    finishCompile();
    await loading;
    expect(vertices()).toBe(verticesOf('babydoll'));
    expect(verticesOf('babydoll')).not.toBe(verticesOf('slip'));
  });

  it('keeps the old engine when the new one cannot be created', async () => {
    const { showcase, finishCompile } = setup();
    const old = fakeFactory(fakeEngine('old'));
    const first = showcase.useEngine(old);
    await tick();
    finishCompile();
    await first;
    const broken = fakeFactory(fakeEngine('broken'), () => Promise.reject(new Error('no weights')));
    await expect(showcase.useEngine(broken)).rejects.toThrow('no weights');
    expect(showcase.engine).toBe(old);
    expect(showcase.snapshot()?.engineId).toBe('old');
  });

  it('moves to a new display only once its engine exists', async () => {
    const { showcase, finishCompile } = setup();
    const [hanger, form] = createDisplays();
    let fail = false;
    const engine = fakeEngine('a');
    const factory = fakeFactory(engine, () =>
      fail ? Promise.reject(new Error('device lost')) : Promise.resolve(engine),
    );
    const first = showcase.useEngine(factory);
    await tick();
    finishCompile();
    await first;
    const collidersOn = (display: typeof hanger) => [{ type: 'plane' }, ...display.colliders];
    expect(showcase.snapshot()?.colliders).toMatchObject(collidersOn(hanger));

    // The engine can't be created again: the old garment keeps running on the old display.
    fail = true;
    await expect(showcase.setDisplay(form)).rejects.toThrow('device lost');
    expect(showcase.engine).toBe(factory);
    expect(showcase.snapshot()?.colliders).toMatchObject(collidersOn(hanger));

    fail = false;
    const moving = showcase.setDisplay(form);
    await tick();
    finishCompile();
    await moving;
    expect(showcase.snapshot()?.colliders).toMatchObject(collidersOn(form));
  });

  it('cleans up and runs nothing when the new engine fails to compile', async () => {
    const { showcase, finishCompile } = setup();
    const engine = fakeEngine('a');
    const dispose = vi.spyOn(engine, 'dispose');
    const loading = showcase.useEngine(fakeFactory(engine));
    await tick();
    finishCompile(new Error('pipeline rejected'));
    await expect(loading).rejects.toThrow('pipeline rejected');
    expect(dispose).toHaveBeenCalled();
    expect(showcase.engine).toBeNull();
    expect(showcase.snapshot()).toBeNull();
  });

  it('dresses the twin in its own fabric, and changes it without loading the engine again', async () => {
    const { showcase, finishCompile } = setup();
    const engine = fakeEngine('a');
    const added = vi.spyOn(engine, 'addCloth');
    const create = vi.fn(() => Promise.resolve(engine));
    const look = {
      garment: 'nightgown',
      style: 'slip',
      teeStyle: 'oversized',
      fabric: 'satin',
      print: 'none',
      color: '#ffffff',
    } as const;
    void showcase.setTwin({ display: createDisplays()[0], shift: 1 });
    showcase.setLook({ ...look, twinFabric: 'denim' });
    const loading = showcase.useEngine(fakeFactory(engine, create));
    await tick();
    finishCompile();
    await loading;
    const fabrics = () => added.mock.calls.map(([spec]) => spec.fabric);
    expect(fabrics()).toEqual(['satin', 'denim']);

    added.mockClear();
    showcase.setLook({ ...look, twinFabric: 'chiffon' });
    expect(fabrics()).toEqual(['satin', 'chiffon']);

    // Without a fabric of its own, the twin wears the garment's.
    added.mockClear();
    showcase.setLook(look);
    expect(fabrics()).toEqual(['satin', 'satin']);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('hands the stage wind to the engine, and says calm once', async () => {
    const { showcase, finishCompile } = setup();
    const engine = fakeEngine('a');
    const setWind = vi.spyOn(engine, 'setWind');
    const loading = showcase.useEngine(fakeFactory(engine));
    await tick();
    finishCompile();
    await loading;

    showcase.step(1 / 60);
    expect(setWind).not.toHaveBeenCalled(); // calm until the visitor asks

    showcase.step(1 / 60, [0.5, 0, -0.2]);
    showcase.step(1 / 60, [0.6, 0, -0.3]);
    expect(setWind.mock.lastCall![0]).toEqual([0.6, 0, -0.3]);

    showcase.step(1 / 60, [0, 0, 0]);
    expect(setWind.mock.lastCall![0]).toEqual([0, 0, 0]);
    const calls = setWind.mock.calls.length;
    showcase.step(1 / 60, [0, 0, 0]);
    expect(setWind.mock.calls.length).toBe(calls); // nothing more to say once calm
  });

  it('drops the first garment into place when asked, with the engine waiting, and only that one', async () => {
    const { showcase, finishCompile } = setup();
    const engine = fakeEngine('a');
    const step = vi.spyOn(engine, 'step');
    const reset = vi.spyOn(engine, 'reset');
    const meshes = vi.spyOn(engine, 'addCloth');
    const height = () => meshes.mock.lastCall![1].position.y;
    showcase.dropNext();
    const loading = showcase.useEngine(fakeFactory(engine));
    await tick();
    finishCompile();
    await loading;

    expect(height()).toBe(DROP_HEIGHT);
    showcase.step(1 / 60);
    expect(step).not.toHaveBeenCalled();
    for (let i = 0; i < 60; i++) showcase.step(1 / 60);
    expect(height()).toBe(0);
    expect(step).toHaveBeenCalled();

    // Another look simply appears in its place.
    const look = { garment: 'nightgown', teeStyle: 'oversized', print: 'none', color: '#ffffff' };
    showcase.setLook({ ...look, style: 'babydoll', fabric: 'satin' } as GarmentLook);
    expect(height()).toBe(0);

    // Reset puts a garment still falling where it belongs.
    showcase.dropNext();
    showcase.setLook({ ...look, style: 'slip', fabric: 'satin' } as GarmentLook);
    expect(height()).toBe(DROP_HEIGHT);
    showcase.reset();
    expect(height()).toBe(0);
    expect(reset).toHaveBeenCalled();
  });
});
