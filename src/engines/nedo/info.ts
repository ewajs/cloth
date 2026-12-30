import type { EngineInfo } from '../types';

export const NEDO_INFO: EngineInfo = {
  id: 'nedo',
  name: 'NeDO',
  backend: 'webgpu',
  requires: 'webgpu',
  capabilities: {
    selfCollision: true,
    // Not tried with one garment over another yet.
    layers: false,
    evenEdges: false,
    // A satin slip rests on the pole, but a chiffon maxi's hem gets past it and stays caught there
    // (docs/verification.md, "The stand's pole").
    stand: false,
    // Clean up to 3.3 rad/s; at 4.9 the skirt tears through the form (docs/engines.md).
    maxTurnSpeed: 2.5,
    // Clean at the walk's own pace (1.02 rad/s), skirt and jeans. See docs/engines.md, "A form that
    // walks".
    maxStrideSpeed: 1.05,
  },
  homepage: 'https://github.com/zhojyu/nedo',
  license: {
    code: 'Apache-2.0',
    weights: 'Pretrained weights for non-commercial research use only',
    commercialUse: false,
  },
};
