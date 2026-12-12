# cloth

An interactive cloth showcase that runs real-time cloth simulation in the browser: a generic
nightgown on a hanger (later a dress form), with a switch to compare different cloth engines live.

Live demo: https://ewajs.github.io/cloth/ (deployed from `main` by GitHub Actions).

NeDO needs WebGPU: a recent Chrome or Edge on desktop, Chrome on Android, or Safari 26+ on iOS and
macOS. Inside Instagram and other in-app browsers, open the link in your browser. Without WebGPU the
demo starts on Jolt, which runs anywhere WebAssembly does.

## Status

Work in progress. See [docs/architecture.md](docs/architecture.md) for the design and the milestone plan, [docs/engines.md](docs/engines.md) for how each engine works and is tuned, and [CLAUDE.md](CLAUDE.md) for the decisions behind it and how to contribute.

| Milestone | What | State |
| --- | --- | --- |
| 0 | Scaffold, CI, Pages deploy; `ClothEngine` interface; NeDO engine; hanging slip nightgown; panel | in progress |
| 1 | Jolt engine (WASM); fallback when WebGPU is missing | in progress |
| 2 | Parametric nightgown silhouettes, fabrics, dress form on a turntable | in progress (styles, fabrics and dress form done; touch controls to check) |
| 3 | Our own XPBD engine on WebGPU | planned |
| 4 | Credits and licenses page, polish | in progress (credits dialog done) |

## Engines and licenses

| Engine | Runs on | Code license | Weights | Commercial use |
| --- | --- | --- | --- | --- |
| [NeDO](https://github.com/zhojyu/nedo) via [nedo-web-sim](https://github.com/scottstts/NeDO-Web-Sim) | WebGPU | Apache-2.0 | Pretrained checkpoint, **non-commercial research use only** (see below) | No |
| [Jolt Physics](https://github.com/jrouwe/JoltPhysics.js) | WASM (CPU) | MIT | n/a | Yes |
| XPBD (ours, planned) | WebGPU | Apache-2.0 | n/a | Yes |

**About NeDO's weights.** NeDO's code is Apache-2.0, but its authors state that the released
pretrained checkpoint should be treated as non-commercial / research-only, because its training data
(AMASS motions, SMPL bodies) is not cleared for commercial use
([zhojyu/nedo#3](https://github.com/zhojyu/nedo/issues/3)). This demo is free, non-commercial and shows
generic garments, and the panel says next to the engine switch that NeDO's weights are for
non-commercial research use. The weights are not stored in this repository: they come from the public
`nedo-web-sim` npm package at install time and are served as a separate file, downloaded only when
NeDO is selected.

## Development

Node 24 (`nvm use`); anything from 22.12 works (on older 22.x, npm silently skips rolldown's native binding and `vite` fails to start).

```bash
npm ci
npm run dev        # local dev server
npm run check      # format, lint, types, unit tests and production build (what CI runs)
npm run format     # rewrite files with Prettier
npm run build      # outputs dist/ (served under /cloth/; override with BASE_PATH=/)
npm run test:e2e   # Playwright in your installed Chrome (needs a GPU; local only, not in CI)
```

Any setup can be shared as a link, e.g. `?engine=jolt&display=form&style=long-v&fabric=lace&color=blush`.
Add `?debug` for a diagnostics overlay, debug logs and `window.cloth` (cloth positions for tests).

Browser tests build the site, serve it under `/cloth/` and open real Chrome (headed). The `webgpu`
project is strict: without a WebGPU adapter it fails instead of falling back. The `no-webgpu`
project removes WebGPU from the page and expects the demo to start on Jolt. Every test fails on an
unexpected console error or warning; a test that expects one declares it with `allowConsole`.

## Credits

- NeDO: Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin, Anka He Chen (NVIDIA and Dalian University of Technology).
- NeDO Web Sim (WebGPU port and Three.js bindings): [@scottstts](https://github.com/scottstts).
- Inspired by [vercel-nedo](https://github.com/rauchg/vercel-nedo).

## License

Code in this repository: Apache-2.0 (see [LICENSE](LICENSE)). Third-party engines and weights keep their own licenses, listed above.
