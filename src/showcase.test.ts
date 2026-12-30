import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import type { ClothEngine, ColliderSpec, EngineContext, EngineFactory } from './engines/types';
import { styleById } from './garments/styles';
import { createDisplays } from './scene/displays';
import { REST_POSE, type FormPose } from './scene/formMotion';
import { REST_LIMBS } from './scene/formRig';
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
      capabilities: {
        selfCollision: false,
        layers: false,
        evenEdges: true,
        stand: true,
        maxTurnSpeed: 0,
        maxStrideSpeed: 0,
      },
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

  it('leaves the stand out for an engine whose cloth gets caught on it', async () => {
    const [, form] = createDisplays();
    const isStand = (c: ColliderSpec) => c.type === 'capsule' && c.stand === true;
    for (const stand of [true, false]) {
      const { showcase, finishCompile } = setup();
      const engine = fakeEngine('a');
      (engine.info.capabilities as { stand: boolean }).stand = stand;
      const add = vi.spyOn(engine, 'addCollider');
      const loading = showcase.useEngine(fakeFactory(engine), form);
      await tick();
      finishCompile();
      await loading;
      const added = add.mock.calls.map(([collider]) => collider);
      expect(added.filter(isStand)).toHaveLength(stand ? 1 : 0);
      expect(added).toHaveLength(form.colliders.length + (stand ? 1 : 0)); // and the floor
      expect(showcase.snapshot()?.colliders).toEqual(added);
    }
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

  it('puts the robe on over the garment, on an engine that keeps the two apart', async () => {
    const { showcase, finishCompile } = setup();
    const form = createDisplays(1, undefined, 'robe')[1];
    const plain = fakeEngine('plain');
    const { info } = plain;
    const layered: ClothEngine = {
      ...fakeEngine('layered'),
      info: { ...info, id: 'layered', capabilities: { ...info.capabilities, layers: true } },
    };
    let id = 0;
    const plainAdd = vi.spyOn(plain, 'addCloth');
    const add = vi.spyOn(layered, 'addCloth').mockImplementation(() => ({ id: ++id }));
    const reset = vi.spyOn(layered, 'reset');
    const remove = vi.spyOn(layered, 'removeCloth');
    const load = async (engine: ClothEngine) => {
      const loading = showcase.useEngine(fakeFactory(engine), form);
      await tick();
      finishCompile();
      await loading;
    };
    const look: GarmentLook = {
      garment: 'nightgown',
      style: 'slip',
      teeStyle: 'oversized',
      fabric: 'satin',
      robe: 'velvet',
      color: '#ffffff',
      print: 'dots',
    };
    showcase.setLook(look);
    await load(plain);
    expect(plainAdd).toHaveBeenCalledTimes(1);
    expect(showcase.snapshot()?.robe).toBeNull();

    await load(layered);
    expect(add.mock.calls.map(([spec]) => spec.fabric)).toEqual(['satin', 'velvet']);
    // In a color that contrasts with the garment's, and again when that one changes.
    const robeHex = () => {
      const { material } = add.mock.calls[1][1] as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshPhysicalNodeMaterial
      >;
      return `#${material.color.getHexString()}`;
    };
    expect(robeHex()).toBe('#2f3e5c');
    showcase.setLook({ ...look, color: '#25242b' });
    expect(robeHex()).toBe('#efe7dc');
    showcase.setLook(look);
    const robe = showcase.snapshot()?.robe?.spec;
    expect(robe?.contact).toBeCloseTo(0.008);
    expect(showcase.snapshot()?.spec.contact).toBeUndefined();
    expect(showcase.grabTargets()).toHaveLength(2);
    showcase.reset();
    expect(reset.mock.calls).toEqual([[{ id: 1 }], [{ id: 2 }]]);

    showcase.setLook({ ...look, robe: undefined });
    expect(remove.mock.calls).toEqual([[{ id: 1 }], [{ id: 2 }]]);
    expect(showcase.snapshot()?.robe).toBeNull();
    expect(showcase.grabTargets()).toHaveLength(1);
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

describe('Showcase, with a form that moves', () => {
  const look = {
    garment: 'nightgown',
    style: 'slip',
    teeStyle: 'oversized',
    fabric: 'satin',
    color: '#ffffff',
    print: 'none',
  } as const;
  const turned: FormPose = { yaw: 1, lean: 0.02, limbs: REST_LIMBS };

  /** Spies in place of the engine's methods these tests watch, with a handle per collider. */
  function spy(engine: ClothEngine) {
    let handles = 0;
    const spies = {
      addCollider: vi.fn<ClothEngine['addCollider']>(() => ({ id: handles++ })),
      moveCollider: vi.fn<ClothEngine['moveCollider']>(),
      movePins: vi.fn<ClothEngine['movePins']>(),
      step: vi.fn<ClothEngine['step']>(),
      removeCloth: vi.fn(),
      reset: vi.fn(),
    };
    Object.assign(engine, spies);
    return spies;
  }

  /** A showcase running an engine that can move things (or can't), on the hanger or the form. */
  async function moving(display: 'hanger' | 'form', motion = true) {
    const ctx = { renderer: { compileAsync: () => Promise.resolve() } } as unknown as EngineContext;
    const displays = createDisplays();
    const on = displays.find((d) => d.id === display)!;
    const showcase = new Showcase(ctx, new THREE.Scene(), new THREE.PerspectiveCamera(), on, look);
    const engine = fakeEngine('fake');
    (engine.info.capabilities as { maxTurnSpeed: number }).maxTurnSpeed = motion ? 2 : 0;
    const spies = spy(engine);
    await showcase.useEngine(fakeFactory(engine));
    return { showcase, engine, on, displays, ...spies };
  }

  it('moves the drawn form, every collider but the floor and the pins, all alike', async () => {
    const { showcase, on, moveCollider, movePins } = await moving('form');
    expect(showcase.canMove).toBe(true);
    showcase.setPose(turned);
    expect(on.object.rotation.y).toBe(turned.yaw);
    expect(on.object.rotation.z).toBe(turned.lean);
    // One call per collider, with the handle it was added under; the floor's is the same plane.
    const moves = moveCollider.mock.calls;
    expect(moves.length).toBe(on.colliders.length + 1);
    expect(moves.map(([handle]) => handle.id)).toEqual(moves.map((_, i) => i));
    expect(moves[0][1].type).toBe('plane');
    on.object.updateMatrixWorld();
    const first = on.colliders[0];
    const moved = moves[1][1];
    if (first.type !== 'capsule' || moved.type !== 'capsule') throw new Error('a capsule');
    const drawn = new THREE.Vector3(...first.a).applyMatrix4(on.object.matrixWorld);
    expect(moved.a[0]).toBeCloseTo(drawn.x, 6);
    expect(moved.a[1]).toBeCloseTo(drawn.y, 6);
    expect(moved.a[2]).toBeCloseTo(drawn.z, 6);
    // The pins: one point per pinned vertex, moved the same way.
    const spec = showcase.snapshot()!.spec;
    const [, pins] = movePins.mock.calls[0];
    expect(pins.length).toBe(3 * spec.pinned.length);
    const pin = new THREE.Vector3(
      ...spec.positions.subarray(3 * spec.pinned[0], 3 * spec.pinned[0] + 3),
    );
    pin.applyMatrix4(on.object.matrixWorld);
    expect(pins[0]).toBeCloseTo(pin.x, 5);
    expect(pins[2]).toBeCloseTo(pin.z, 5);
    expect(showcase.snapshot()!.pose).toEqual(turned);
  });

  it('asks the engine for nothing while the pose stays the same', async () => {
    const { showcase, moveCollider, movePins } = await moving('form');
    showcase.setPose(turned);
    const calls = moveCollider.mock.calls.length;
    showcase.setPose({ ...turned });
    expect(moveCollider.mock.calls.length).toBe(calls);
    expect(movePins.mock.calls.length).toBe(1);
  });

  it('leaves a hanger, and a form on an engine that cannot move it, where they are', async () => {
    for (const { showcase, on, moveCollider, movePins } of [
      await moving('hanger'),
      await moving('form', false),
    ]) {
      expect(showcase.canMove).toBe(false);
      showcase.setPose(turned);
      expect(on.object.rotation.y).toBe(0);
      expect(moveCollider).not.toHaveBeenCalled();
      expect(movePins).not.toHaveBeenCalled();
    }
  });

  it('builds a new garment where the form stands, and resets to there', async () => {
    const { showcase, reset, removeCloth } = await moving('form');
    const rest = showcase.snapshot()!.spec.positions.slice();
    showcase.setPose(turned);
    // The engine's own reset would go back to the pose the garment was built in: build it anew.
    showcase.reset();
    expect(reset).not.toHaveBeenCalled();
    expect(removeCloth).toHaveBeenCalledTimes(1);
    const built = showcase.snapshot()!.spec.positions;
    expect(built[0]).not.toBeCloseTo(rest[0], 3);
    // Same shape, turned: its height is the lean's doing only.
    expect(built.length).toBe(rest.length);
    // Built here, so now the engine's reset is right.
    showcase.reset();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('starts an engine that can move on the pose asked for while the last one could not', async () => {
    const { showcase, on } = await moving('form', false);
    showcase.setPose(turned);
    const engine = fakeEngine('mover');
    (engine.info.capabilities as { maxTurnSpeed: number }).maxTurnSpeed = 2;
    const { addCollider, moveCollider } = spy(engine);
    await showcase.useEngine(fakeFactory(engine));
    expect(on.object.rotation.y).toBe(turned.yaw);
    // Its colliders were added there, so nothing has to sweep to the pose.
    const added = addCollider.mock.calls[1][0];
    const first = on.colliders[0];
    if (first.type !== 'capsule' || added.type !== 'capsule') throw new Error('a capsule');
    expect(added.a[0]).not.toBeCloseTo(first.a[0], 3);
    showcase.setPose(turned);
    expect(moveCollider).not.toHaveBeenCalled();
  });

  it('puts a display back at rest when it leaves the stage', async () => {
    const { showcase, on, displays } = await moving('form');
    showcase.setPose(turned);
    await showcase.setDisplay(displays[0]);
    expect(on.object.rotation.y).toBe(0);
    expect(showcase.snapshot()!.pose).toEqual(REST_POSE);
  });

  /** A showcase with the skirt on the legs form, on an engine that walks (or only turns). */
  async function walking(stride = 1) {
    const ctx = { renderer: { compileAsync: () => Promise.resolve() } } as unknown as EngineContext;
    const on = createDisplays(1, undefined, 'legs').find((d) => d.id === 'legs')!;
    const showcase = new Showcase(ctx, new THREE.Scene(), new THREE.PerspectiveCamera(), on, {
      ...look,
      garment: 'skirt',
    });
    const engine = fakeEngine('fake');
    Object.assign(engine.info.capabilities, { maxTurnSpeed: 2, maxStrideSpeed: stride });
    const spies = spy(engine);
    await showcase.useEngine(fakeFactory(engine));
    return { showcase, engine, on, ...spies };
  }
  const stride: FormPose = {
    yaw: 0,
    lean: 0,
    limbs: { ...REST_LIMBS, hip: [0.3, -0.3], knee: [0.4, 0], float: 1 },
  };
  const zOf = (c: ColliderSpec) => (c.type === 'capsule' ? Math.max(c.a[2], c.b[2]) : 0);

  it('bends the legs: thighs and shins move, the pelvis and the pins stay', async () => {
    const { showcase, on, moveCollider, movePins } = await walking();
    expect(showcase.maxStrideSpeed).toBe(1);
    showcase.setPose(stride, 1);
    const moved = moveCollider.mock.calls.map(([, spec]) => spec);
    // The floor, then the display's colliders in order: each where its bone went.
    on.colliders.forEach((rest, i) => {
      const part = on.rig!.bones[i].part;
      if (part === 'trunk') expect(moved[i + 1]).toEqual(rest);
      else expect(moved[i + 1]).not.toEqual(rest);
    });
    expect(Math.max(...moved.map(zOf))).toBeGreaterThan(0.1);
    const rest = showcase.snapshot()!.spec;
    const pins = movePins.mock.calls[0][1];
    rest.pinned.forEach((v, k) => expect(pins[3 * k + 2]).toBe(rest.positions[3 * v + 2]));
    expect(on.object.getObjectByName('hang')!.visible).toBe(true);
  });

  it('stands the form straight for a new garment, then eases back into the walk', async () => {
    const { showcase, step, moveCollider } = await walking();
    // A new engine's garment is on a standing form: no time has passed, so nothing bends yet.
    showcase.setPose(stride, 0);
    expect(moveCollider).not.toHaveBeenCalled();
    showcase.setPose(stride, 1);
    expect(showcase.snapshot()!.pose.limbs.knee[0]).toBe(0.4);
    showcase.reset();
    expect(showcase.snapshot()!.pose.limbs).toBe(REST_LIMBS);
    // The engine got a step to bring its colliders back under the garment.
    expect(step).toHaveBeenCalledTimes(1);
    expect(moveCollider.mock.calls.at(-1)![1]).toEqual(showcase.snapshot()!.colliders.at(-1));
    showcase.setPose(stride, 0.5);
    expect(showcase.snapshot()!.pose.limbs.knee[0]).toBeCloseTo(0.2, 12);
    showcase.setPose(stride, 0.5);
    expect(showcase.snapshot()!.pose.limbs.knee[0]).toBe(0.4);
  });

  it('only turns on an engine that cannot walk, and on a form without legs', async () => {
    const { showcase } = await walking(0);
    showcase.setPose({ ...stride, yaw: 1 }, 1);
    expect(showcase.snapshot()!.pose).toEqual({ yaw: 1, lean: 0, limbs: REST_LIMBS });
    const torso = await moving('form');
    expect(torso.showcase.maxStrideSpeed).toBe(0);
    torso.showcase.setPose({ ...stride, yaw: 1 }, 1);
    expect(torso.showcase.snapshot()!.pose.limbs).toBe(REST_LIMBS);
  });

  it('keeps the base flat on the floor while the form leans', async () => {
    const { showcase, on } = await moving('form');
    showcase.setPose(turned);
    expect(on.object.getObjectByName('base')!.rotation.z).toBe(-turned.lean);
  });
});
