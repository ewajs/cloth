import type { EngineInfo } from '../types';

export const VEIL_INFO: EngineInfo = {
  id: 'veil',
  name: 'Veil',
  backend: 'webgpu',
  requires: 'webgpu',
  capabilities: {
    // Not yet: front and back panels may pass through each other (see docs/veil-gate.md).
    selfCollision: false,
    // XPBD with one iteration per substep handles uneven edges; keep NeDO's sharper collar cut.
    evenEdges: false,
  },
  homepage: 'https://github.com/ewajs/veil',
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
