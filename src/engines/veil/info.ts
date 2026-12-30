import type { EngineInfo } from '../types';

export const VEIL_INFO: EngineInfo = {
  id: 'veil',
  name: 'Veil',
  backend: 'webgpu',
  requires: 'webgpu',
  capabilities: {
    // Point–triangle, within and between cloths of one world, keeping layers a thickness apart.
    selfCollision: true,
    // Even edges: columns spaced by angle crowd to 2 mm at a flat top's sides, under the thickness
    // that self-collision keeps between vertices, and those edges tear open at rest.
    evenEdges: true,
    // Colliders can move, pins can't yet (Veil's V2 in docs/backlog.md), so the form stands still.
    motion: false,
  },
  homepage: 'https://github.com/ewajs/veil',
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
