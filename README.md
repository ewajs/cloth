# cloth

A generic nightgown, a T-shirt, a hoodie, a button-up shirt, a pair of jeans and a flared skirt simulated as real cloth, live in the browser, with a switch
between cloth engines: drag it, change the style, fabric, print and color, put it on a hanger, a dress form or a legs form in sizes
XS to XL, try it on your own measurements, see where it fits with a fit map and compare two sizes or two fabrics, set the wind's strength and direction, make the form turn so the skirt flares or walk in place, put an open robe over the slip, and compare how each engine drapes it, one at a time or side by side.
Save a product photo, record a looping clip, copy a link to the exact setup, or copy the code to embed it in your own page. Light and dark, English and Spanish,
desktop and phone.

Things to try:

- [A maxi on a form that walks](https://ezequielwajs.com/cloth/?display=form&style=maxi&motion=walk):
  Walk, on nightgowns, the skirt and the jeans.
- [A skirt on a whole mannequin, walking](https://ezequielwajs.com/cloth/?garment=skirt&display=mannequin&motion=walk):
  a figure with a head, arms and feet that stands, sways or walks (nightgowns, the skirt, the jeans).
- [An open robe over the slip](https://ezequielwajs.com/cloth/?robe&color=wine): two
  garments, one on the other (Veil only).
- [A gingham skirt on a form that turns](https://ezequielwajs.com/cloth/?garment=skirt&print=gingham&color=sage&motion=turn):
  Sway, so the skirt flares.
- [Satin next to chiffon](https://ezequielwajs.com/cloth/?display=form&compare=chiffon&breeze): two
  fabrics side by side in the same breeze.
- [A walking skirt to record](https://ezequielwajs.com/cloth/?garment=skirt&motion=walk): press
  Clip for an 8 s video that loops, the form's steps included.
- [The same skirt as an embed](https://ezequielwajs.com/cloth/?garment=skirt&fabric=cotton&print=gingham&color=sage&breeze&embed):
  press Embed on any look to copy the code that puts it on your own page (see
  [Embedding a garment](#embedding-a-garment)).

Live demo: https://ezequielwajs.com/cloth/ (deployed from `main` by GitHub Actions). Use the https
address: browsers only offer WebGPU on secure pages, so over plain http Veil and NeDO are unavailable.

Three engines: [Veil](https://github.com/ewajs/veil), our own XPBD cloth solver (the default), NeDO,
a learned solver, and Jolt, a game physics engine. Veil and NeDO need WebGPU: a recent Chrome or
Edge on desktop, Chrome on Android, or Safari 26+ on iOS and macOS. Inside Instagram and other
in-app browsers, open the link in your browser. Without WebGPU the demo starts on Jolt, which runs
anywhere WebAssembly does.

## Docs

- [docs/architecture.md](docs/architecture.md): how the code is organized and why.
- [docs/engines.md](docs/engines.md): how each engine works, its fabric tuning and its gaps.
- [docs/design.md](docs/design.md): the studio, themes, tokens, components, motion, phone layout.
- [docs/verification.md](docs/verification.md): what is tested, measured fps, what is not verified.
- [CLAUDE.md](CLAUDE.md): the decisions behind it and how the work is done.

| Milestone | What                                                                           | State   |
| --------- | ------------------------------------------------------------------------------ | ------- |
| 0         | Scaffold, CI, Pages deploy; `ClothEngine` interface; NeDO engine; slip; panel | done    |
| 1         | Jolt engine (WASM); fallback when WebGPU is missing                            | done    |
| 2         | Nightgown styles, fabrics, lace, dress form                                    | done    |
| 2.5       | Looks and UX: studio, themes, languages, phone sheet, motion                   | done    |
| 2.6       | More garments: T-shirt, hoodie, button-up shirt, jeans and skirt on a legs form | done    |
| 3         | Our own XPBD engine on WebGPU (Veil), the default since Dec 14, 2026           | done    |

## Engines and licenses

| Engine | Runs on | Code license | Weights | Commercial use |
| --- | --- | --- | --- | --- |
| [Veil](https://github.com/ewajs/veil) (ours) | WebGPU | MIT | n/a | Yes |
| [NeDO](https://github.com/zhojyu/nedo) via [nedo-web-sim](https://github.com/scottstts/NeDO-Web-Sim) | WebGPU | Apache-2.0 | Pretrained checkpoint, **non-commercial research use only** (see below) | No |
| [Jolt Physics](https://github.com/jrouwe/JoltPhysics.js) | WASM (CPU) | MIT | n/a | Yes |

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
npm run dev           # local dev server
npm run check         # format, i18n, lint, types, unit tests and production build (what CI runs)
npm run format        # rewrite files with Prettier
npm run build         # outputs dist/ (served under /cloth/; override with BASE_PATH=/)
npm run test:e2e      # Playwright in your installed Chrome (needs a GPU; local only, not in CI)
npm run i18n:extract  # after changing UI strings: update xliff/es-AR.xlf, add the translations,
npm run i18n:build    # then regenerate src/generated/
```

Any setup can be shared as a link, e.g.
`?engine=jolt&display=form&style=long-v&size=m&fabric=lace&print=floral&color=blush` (add `&compare` for
two engines side by side, `&compare=nedo` to name the one on the right, or a fabric, `&compare=denim`, for two fabrics on one engine). `breeze` turns the wind on: `breeze=1.5&wind=90` sets its strength and where it blows (degrees from above, 0 to the right, 90 away). `robe=velvet` puts an open robe over the slip or the long V-neck (Veil only). `color` also takes any hex color without its `#`, e.g. `color=c45a3b`.
Add `?debug` for a diagnostics overlay, debug logs and `window.cloth` (cloth positions for tests).

Browser tests build the site, serve it under `/cloth/` and open real Chrome (headed). The `webgpu`
project is strict: without a WebGPU adapter it fails instead of falling back. The `no-webgpu`
project removes WebGPU from the page and expects the demo to start on Jolt. Every test fails on an
unexpected console error or warning; a test that expects one declares it with `allowConsole`.

## Embedding a garment

`?embed` shows only the garment in its studio, with no panel, for an iframe on another page. It takes
the same parameters as any link: set a garment up in the demo and press **Embed**, which copies
this code for the garment on show (or copy its link and add `embed`).

```html
<iframe
  src="https://ezequielwajs.com/cloth/?embed&garment=skirt&fabric=cotton&print=gingham&color=sage&breeze"
  title="A gingham skirt you can move, in 3D"
  style="width: 100%; height: 560px; border: 0"
  loading="lazy"
></iframe>
```

- Visitors pull the cloth and drag sideways to turn around it. A finger moving up or down beside the
  cloth, and the mouse wheel, scroll your page; pinch to zoom (on a trackpad too).
- Leave `engine` out, so each device gets the best one it can run: without WebGPU that is Jolt.
- Light or dark follows the visitor's system.
- NeDO's weights are for non-commercial research use only, so don't embed `engine=nedo` on a
  commercial page. An embed running NeDO says so in a small line at its bottom corner; the code
  Embed copies names no engine, so it never runs NeDO.

## Credits

- NeDO: Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin, Anka He Chen (NVIDIA and Dalian University of Technology).
- NeDO Web Sim (WebGPU port and Three.js bindings): [@scottstts](https://github.com/scottstts).
- Inspired by [vercel-nedo](https://github.com/rauchg/vercel-nedo).
- Icons: [Lucide](https://lucide.dev) (ISC). Animation: [Motion](https://motion.dev) (MIT).

## License

Code in this repository: Apache-2.0 (see [LICENSE](LICENSE)). Third-party engines and weights keep their own licenses, listed above.
