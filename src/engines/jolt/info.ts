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
    // Slivers in a flat hanger cut made its stretch spike past 2× (see docs/engines.md).
    evenEdges: true,
    // Colliders become kinematic bodies and pins are written per substep (docs/engines.md).
    motion: true,
  },
  homepage: 'https://github.com/jrouwe/JoltPhysics.js',
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
