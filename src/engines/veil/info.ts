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
    // A mesh can't fold softer than its edges allow (`bendComplianceFloor`), and on the usual one
    // chiffon came out up to 98 times stiffer than it is: broad panels instead of soft folds. At
    // 1.35 that drops to about 40, still at 102-120 fps on an M1 Pro; 1.5 fell to 75-95, 2 to 24.
    meshDetail: { chiffon: 1.35 },
    // Colliders can move, pins can't yet (Veil's V2 in docs/backlog.md), so the form stands still.
    maxTurnSpeed: 0,
  },
  homepage: 'https://github.com/ewajs/veil',
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
