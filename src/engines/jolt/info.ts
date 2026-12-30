import type { EngineInfo } from '../types';
import { SELF_COLLISION } from './selfCollision';

export const JOLT_INFO: EngineInfo = {
  id: 'jolt',
  name: 'Jolt',
  backend: 'wasm',
  requires: null,
  capabilities: {
    // Jolt soft bodies collide with other bodies, not with themselves; our own pass adds it.
    selfCollision: SELF_COLLISION,
    // Our pass keeps a cloth from itself only (`selfCollision.ts`).
    layers: false,
    // Slivers in a flat hanger cut made its stretch spike past 2× (see docs/engines.md).
    evenEdges: true,
    stand: true,
    // Colliders become kinematic bodies and pins are written per substep. Faster than this the
    // skirt's folds pass through each other (docs/engines.md, "A form that moves").
    maxTurnSpeed: 1.25,
    // The walk's own pace (1.02 rad/s) is clean at 60 Hz; at 1.5 times it the jeans tear at the
    // crotch (edges 5 times their length). See docs/engines.md, "A form that walks".
    maxStrideSpeed: 1.05,
  },
  homepage: 'https://github.com/jrouwe/JoltPhysics.js',
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
