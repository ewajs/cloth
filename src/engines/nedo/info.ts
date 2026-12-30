import type { EngineInfo } from '../types';

export const NEDO_INFO: EngineInfo = {
  id: 'nedo',
  name: 'NeDO',
  backend: 'webgpu',
  requires: 'webgpu',
  capabilities: { selfCollision: true, evenEdges: false, motion: true },
  homepage: 'https://github.com/zhojyu/nedo',
  license: {
    code: 'Apache-2.0',
    weights: 'Pretrained weights for non-commercial research use only',
    commercialUse: false,
  },
};
