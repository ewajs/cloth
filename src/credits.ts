/** Libraries the demo ships, for the credits dialog (engines come from their own `EngineInfo`). */
export const LIBRARIES: readonly { name: string; license: string; homepage: string }[] = [
  { name: 'three.js', license: 'MIT', homepage: 'https://threejs.org/' },
  { name: 'Lit', license: 'BSD-3-Clause', homepage: 'https://lit.dev/' },
  { name: 'Motion', license: 'MIT', homepage: 'https://motion.dev/' },
  { name: 'Lucide icons', license: 'ISC', homepage: 'https://lucide.dev/' },
  {
    name: 'nedo-web-sim (NeDO in WebGPU)',
    license: 'Apache-2.0',
    homepage: 'https://github.com/scottstts/NeDO-Web-Sim',
  },
];

export const SOURCE_URL = 'https://github.com/ewajs/cloth';
