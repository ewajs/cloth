import type { EngineInfo } from '../types';

export const VEIL_INFO: EngineInfo = {
  id: 'veil',
  name: 'Veil',
  backend: 'webgpu',
  requires: 'webgpu',
  capabilities: {
    // Point–triangle, within and between cloths of one world, keeping layers a thickness apart.
    selfCollision: true,
    layers: true,
    // Even edges: columns spaced by angle crowd to 2 mm at a flat top's sides, under the thickness
    // that self-collision keeps between vertices, and those edges tear open at rest.
    evenEdges: true,
    stand: true,
    // A mesh can't fold softer than its edges allow (`bendComplianceFloor`), and on the usual one
    // chiffon came out up to 98 times stiffer than it is: broad panels instead of soft folds. At
    // 1.35 that drops to about 40, still at 102-120 fps on an M1 Pro; 1.5 fell to 75-95, 2 to 24.
    meshDetail: { chiffon: 1.35 },
    // Clean at 3.3 rad/s on the satin skirt (no crossing edges, 116 fps); at 4.9 it folds onto itself
    // while it turns (46 crossing edges) and recovers. See docs/engines.md, "A form that moves".
    maxTurnSpeed: 3,
    // Clean at the walk's own pace (1.02 rad/s), skirt and jeans, at 116 fps. See docs/engines.md,
    // "A form that walks".
    maxStrideSpeed: 1.05,
  },
  homepage: 'https://github.com/ewajs/veil',
  license: {
    code: 'MIT',
    commercialUse: true,
  },
};
