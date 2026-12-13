import type { EngineInfo } from '../types';

export const VEIL_INFO: EngineInfo = {
  id: 'veil',
  name: 'Veil',
  backend: 'webgpu',
  requires: 'webgpu',
  capabilities: {
    // Point–triangle, within and between cloths of one world, keeping layers a thickness apart.
    selfCollision: true,
    // XPBD with one iteration per substep handles uneven edges; keep NeDO's sharper collar cut.
    evenEdges: false,
  },
  homepage: 'https://github.com/ewajs/veil',
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
