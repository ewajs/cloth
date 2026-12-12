import type { EngineInfo } from '../types';

export const JOLT_INFO: EngineInfo = {
  id: 'jolt',
  name: 'Jolt',
  backend: 'wasm',
  requires: null,
  capabilities: {
    // Jolt soft bodies collide with other bodies, not with themselves.
    selfCollision: false,
  },
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
