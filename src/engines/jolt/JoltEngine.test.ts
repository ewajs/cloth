import initJolt from 'jolt-physics';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildSlip } from '../../garments/slip';
import { STYLES } from '../../garments/styles';
import { DRESS_FORM } from '../../scene/dressForm';
import { createDisplays } from '../../scene/displays';
import { deepestPenetration } from '../../../test/geometry';
import { crossingEdges } from '../../../test/selfIntersection';
import type { ClothSpec, ColliderSpec, Vec3 } from '../types';
import { createJoltEngine, type JoltEngineOptions } from './JoltEngine';

const ANCHOR = [0, 1.75, 0] as const;

/** Jolt runs in node through the build with the WASM inlined, so this is the real solver. */
async function setup(params = STYLES[0].params, options?: JoltEngineOptions) {
  const engine = createJoltEngine(await initJolt(), options);
  engine.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0 });
  const slip = buildSlip(ANCHOR, params);
  const spec: ClothSpec = { ...slip, fabric: 'satin' };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(slip.positions.slice(), 3));
  geometry.setIndex(new THREE.BufferAttribute(slip.triangles, 1));
  const mesh = new THREE.Mesh(geometry);
  const cloth = engine.addCloth(spec, mesh);
  return { engine, slip, mesh, cloth };
}

function lowestY(positions: Float32Array): number {
  let min = Infinity;
  for (let i = 1; i < positions.length; i += 3) min = Math.min(min, positions[i]);
  return min;
}

function run(engine: { step(dt: number): void }, seconds: number) {
  for (let t = 0; t < seconds * 60; t++) engine.step(1 / 60);
}

describe('Jolt engine', () => {
  it('hangs the slip from its pins and moves the bound mesh', async () => {
    const { engine, slip, mesh, cloth } = await setup();
    run(engine, 2);
    const pos = engine.latestPositions(cloth)!;
    expect(pos.every(Number.isFinite)).toBe(true);
    for (const i of slip.pinned) expect(pos[3 * i + 1]).toBeCloseTo(slip.positions[3 * i + 1], 4);
    // Fabric barely stretches, so the hem stays within a few centimeters of its rest height.
    expect(Math.abs(lowestY(pos) - lowestY(slip.positions))).toBeLessThan(0.05);
    expect(mesh.geometry.getAttribute('position').array).toEqual(pos);
    engine.dispose();
  });

  it('drags a vertex towards the pointer and lets go', async () => {
    const { engine, slip, cloth } = await setup();
    run(engine, 1);
    const vertex = slip.positions.length / 3 / 2; // somewhere mid-skirt
    const before = engine.latestPositions(cloth)!.slice(3 * vertex, 3 * vertex + 3);
    // Lift it: always reachable, since the long-range constraints stop the slip from stretching.
    const target = [before[0], before[1] + 0.25, before[2]] as const;
    engine.grab(cloth, vertex, target);
    run(engine, 0.5);
    const held = engine.latestPositions(cloth)!;
    expect(held[3 * vertex + 1]).toBeCloseTo(target[1], 2);
    engine.release();
    run(engine, 2);
    const after = engine.latestPositions(cloth)!;
    expect(after[3 * vertex + 1]).toBeLessThan(target[1] - 0.1); // fell back
    engine.dispose();
  });

  it('resets to the starting pose (the rest pose plus the fold seed)', async () => {
    const { engine, cloth } = await setup();
    const start = engine.latestPositions(cloth)!.slice();
    run(engine, 1);
    expect(engine.latestPositions(cloth)).not.toEqual(start);
    engine.reset(cloth);
    expect(engine.latestPositions(cloth)).toEqual(start);
    run(engine, 0.5);
    expect(engine.latestPositions(cloth)!.every(Number.isFinite)).toBe(true);
    engine.dispose();
  });

  it.each(STYLES)('hangs the $id style without touching the floor', async ({ params }) => {
    const { engine, cloth } = await setup(params);
    run(engine, 2);
    const pos = engine.latestPositions(cloth)!;
    expect(pos.every(Number.isFinite)).toBe(true);
    expect(lowestY(pos)).toBeGreaterThan(0.05);
    engine.dispose();
  });

  it.each(STYLES)(
    'dresses the form in the $id style without sinking into it',
    async ({ params }) => {
      const engine = createJoltEngine(await initJolt());
      engine.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0 });
      for (const c of DRESS_FORM) engine.addCollider(c);
      const garment = createDisplays()[1].buildGarment('nightgown', params);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(garment.positions.slice(), 3));
      const cloth = engine.addCloth({ ...garment, fabric: 'satin' }, new THREE.Mesh(geometry));
      run(engine, 2);
      const pos = engine.latestPositions(cloth)!;
      expect(pos.every(Number.isFinite)).toBe(true);
      expect(lowestY(pos)).toBeGreaterThan(-0.01);
      // Contacts keep vertices on the surface, give or take Jolt's vertex radius and solver slack.
      expect(deepestPenetration(pos, DRESS_FORM)).toBeLessThan(0.01);
      engine.dispose();
    },
  );

  it('keeps a slip on the hanger from passing through itself', async () => {
    // Without a body inside, the tube falls flat and its front and back folds meet.
    const crossings = async (selfCollision: boolean) => {
      const hanger = createDisplays()[0];
      const engine = createJoltEngine(await initJolt(), { selfCollision });
      for (const c of hanger.colliders) engine.addCollider(c);
      const garment = hanger.buildGarment('nightgown', STYLES[0].params);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(garment.positions.slice(), 3));
      const cloth = engine.addCloth({ ...garment, fabric: 'satin' }, new THREE.Mesh(geometry));
      run(engine, 1.5);
      const count = crossingEdges(engine.latestPositions(cloth)!, garment.triangles);
      engine.dispose();
      return count;
    };
    expect(await crossings(false)).toBeGreaterThan(50); // the problem the pass solves
    expect(await crossings(true)).toBe(0);
    // Two 1.5 s simulations: about 2 s on an M1, over the 5 s default on a CI runner.
  }, 30_000);

  it("holds a top's threads, letting only its quads' diagonals shear", async () => {
    // Jolt alone took some of the hoodie's rows and columns for diagonals: worst edge 2.13 in this
    // strong wind. With the mesh's own diagonals (`shearEdges`): 1.49.
    const worstInWind = async (shearEdges: Uint32Array | undefined) => {
      const hanger = createDisplays(1, undefined, 'arms')[0];
      const engine = createJoltEngine(await initJolt());
      const hoodie = hanger.buildGarment('hoodie', STYLES[0].params);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(hoodie.positions.slice(), 3));
      const spec: ClothSpec = { ...hoodie, fabric: 'fleece', shearEdges };
      const cloth = engine.addCloth(spec, new THREE.Mesh(geometry));
      run(engine, 2);
      engine.setWind([3.5, 0, 1.4]);
      let worst = 0;
      for (let t = 0; t < 120; t++) {
        engine.step(1 / 60);
        worst = Math.max(worst, worstEdge(engine.latestPositions(cloth)!, hoodie));
      }
      engine.dispose();
      return worst;
    };
    const hoodie = createDisplays(1, undefined, 'arms')[0].buildGarment('hoodie', STYLES[0].params);
    expect(await worstInWind(undefined)).toBeGreaterThan(1.6); // the problem
    expect(await worstInWind(hoodie.shearEdges)).toBeLessThan(1.55);
    // Two 4 s simulations: about 3 s on an M1.
  }, 60_000);
});

/** `p` turned `yaw` radians about the vertical axis. */
function turn(p: Vec3, yaw: number): Vec3 {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]];
}

function turnCollider(c: ColliderSpec, yaw: number): ColliderSpec {
  if (c.type === 'capsule') return { ...c, a: turn(c.a, yaw), b: turn(c.b, yaw) };
  return c.type === 'sphere' ? { ...c, center: turn(c.center, yaw) } : c;
}

describe('Jolt engine, with what the cloth hangs on moving', () => {
  it('carries the slip along when its pins move, without stretching it', async () => {
    const { engine, slip, cloth } = await setup();
    run(engine, 1);
    // A hanger carried 60 cm to the side in a second.
    const pins = new Float32Array(3 * slip.pinned.length);
    let worst = 0;
    for (let frame = 1; frame <= 60; frame++) {
      slip.pinned.forEach((v, k) => {
        pins.set(slip.positions.subarray(3 * v, 3 * v + 3), 3 * k);
        pins[3 * k] += 0.01 * frame;
      });
      engine.movePins(cloth, pins);
      engine.step(1 / 60);
      worst = Math.max(worst, worstEdge(engine.latestPositions(cloth)!, slip));
    }
    // The whole slip went with them, and is left swinging about a point 60 cm over.
    let meanX = 0;
    for (let frame = 0; frame < 240; frame++) {
      engine.step(1 / 60);
      const pos = engine.latestPositions(cloth)!;
      for (let i = 0; i < pos.length; i += 3) meanX += pos[i] / (pos.length / 3) / 240;
      worst = Math.max(worst, worstEdge(pos, slip));
    }
    expect(meanX).toBeGreaterThan(0.52);
    expect(meanX).toBeLessThan(0.68);
    const pos = engine.latestPositions(cloth)!;
    slip.pinned.forEach((v, k) => {
      for (let axis = 0; axis < 3; axis++)
        expect(pos[3 * v + axis]).toBeCloseTo(pins[3 * k + axis], 5);
    });
    // The long-range attachments measure from where the pins are now, so nothing is left behind.
    // The sudden start and the swing shear the cloth (1.68 on its softest diagonals, as a strong
    // gust does), no more.
    expect(worst).toBeLessThan(2);
    engine.dispose();
  });

  it('rejects pins that do not match the cloth', async () => {
    const { engine, cloth } = await setup();
    expect(() => engine.movePins(cloth, new Float32Array(3))).toThrow();
    engine.dispose();
  });

  it('pushes the cloth out of the way of a collider that moves into it', async () => {
    const { engine, cloth } = await setup();
    // A ball beside the hanging slip, then moved through where it hangs in half a second.
    const ball = (x: number): ColliderSpec => ({
      type: 'sphere',
      center: [x, 1.2, 0],
      radius: 0.15,
    });
    const handle = engine.addCollider(ball(-0.6));
    run(engine, 1);
    for (let frame = 1; frame <= 30; frame++) {
      engine.moveCollider(handle, ball(-0.6 + 0.02 * frame));
      engine.step(1 / 60);
    }
    run(engine, 1);
    const pos = engine.latestPositions(cloth)!;
    expect(
      deepestPenetration(pos, [{ a: [0, 1.2, 0], b: [0, 1.2, 0], radius: 0.15 }]),
    ).toBeLessThan(0.01);
    engine.dispose();
  });

  it('turns the dress form and the slip pinned to it together', async () => {
    const engine = createJoltEngine(await initJolt());
    engine.addCollider({ type: 'plane', normal: [0, 1, 0], offset: 0 });
    const handles = DRESS_FORM.map((c) => engine.addCollider(c));
    const garment = createDisplays()[1].buildGarment('nightgown', STYLES[0].params);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(garment.positions.slice(), 3));
    const cloth = engine.addCloth({ ...garment, fabric: 'satin' }, new THREE.Mesh(geometry));
    run(engine, 2);
    // Three quarters of a turn in 3 s, easing in and out, then 2 s to come to rest.
    const pins = new Float32Array(3 * garment.pinned.length);
    let yaw = 0;
    let deepest = 0;
    let worst = 0;
    for (let frame = 1; frame <= 180; frame++) {
      yaw = 0.75 * Math.PI * (1 - Math.cos((Math.PI * frame) / 180));
      const turned = DRESS_FORM.map((c) => turnCollider(c, yaw));
      turned.forEach((c, i) => engine.moveCollider(handles[i], c));
      garment.pinned.forEach((v, k) => {
        const rest = garment.positions.subarray(3 * v, 3 * v + 3);
        pins.set(turn([rest[0], rest[1], rest[2]], yaw), 3 * k);
      });
      engine.movePins(cloth, pins);
      engine.step(1 / 60);
      const pos = engine.latestPositions(cloth)!;
      deepest = Math.max(deepest, deepestPenetration(pos, turned as typeof DRESS_FORM));
      worst = Math.max(worst, worstEdge(pos, garment));
    }
    expect(deepest).toBeLessThan(0.015);
    expect(worst).toBeLessThan(2);
    run(engine, 2);
    const pos = engine.latestPositions(cloth)!;
    const turned = DRESS_FORM.map((c) => turnCollider(c, yaw));
    expect(deepestPenetration(pos, turned as typeof DRESS_FORM)).toBeLessThan(0.01);
    expect(worstEdge(pos, garment)).toBeLessThan(1.25);
    expect(crossingEdges(pos, garment.triangles)).toBe(0);
    // It went round with the form: the garment's rest shape, turned, is where it hangs again.
    let off = 0;
    for (let i = 0; i < pos.length; i += 3) {
      const rest = turn(
        [garment.positions[i], garment.positions[i + 1], garment.positions[i + 2]],
        yaw,
      );
      off = Math.max(off, Math.hypot(pos[i] - rest[0], pos[i + 2] - rest[2]));
    }
    expect(off).toBeLessThan(0.15);
    engine.dispose();
  }, 30_000);
});

/** The longest edge of the mesh over its rest length. */
function worstEdge(
  positions: Float32Array,
  rest: { positions: Float32Array; triangles: Uint32Array },
): number {
  const [p, r, tri] = [positions, rest.positions, rest.triangles];
  const length = (q: Float32Array, a: number, b: number) =>
    Math.hypot(q[a * 3] - q[b * 3], q[a * 3 + 1] - q[b * 3 + 1], q[a * 3 + 2] - q[b * 3 + 2]);
  let worst = 0;
  for (let t = 0; t < tri.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [tri[t + k], tri[t + ((k + 1) % 3)]];
      worst = Math.max(worst, length(p, a, b) / length(r, a, b));
    }
  }
  return worst;
}
