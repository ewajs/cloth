# Working on this repo

Read this, then [README.md](README.md) and [docs/architecture.md](docs/architecture.md). Those two
describe what exists; this file holds the context and decisions behind it, and how the owner wants
the work done.

## Why it exists

A free, public, non-commercial demo of a generic (unbranded) nightgown simulated in real time, with a
live switch between cloth engines. If it lands well, a separate commercial build for a small
nightwear seller may follow; that build will use only permissively licensed engines (Jolt, our own
XPBD) and drop NeDO, whose pretrained weights are non-commercial only.

## Decisions so far (and why)

- **Engines behind `ClothEngine`** (`src/engines/types.ts`): NeDO (WebGPU, learned solver), Jolt
  (WASM soft body), our own XPBD on WebGPU next (milestone 3). The app only talks to the interface.
- **NeDO's non-commercial note** sits next to the engine switch: clear, not loud. Keep it.
- **NeDO weights** come from the `nedo-web-sim` npm package as a separate, lazily loaded Vite asset.
  Not from a CDN and never committed to the repo.
- **No WebGPU**: start on Jolt automatically; NeDO stays visible as unsupported, with how to see it.
- **Engine switch is live**: the cloth restarts from rest in the new engine.
- **Hanger first, dress form second** (both done). Spin orbits the camera; no moving colliders.
- **UI**: one Lit web component in plain TypeScript, no app framework. Lit without decorators (Vite 8
  does not transpile them): `static properties` + `declare`.
- **Hosting**: GitHub Pages, deployed from `main` by GitHub Actions. No backend.

## How the owner works

- Talk architecture, design and a plan with reviewable milestones first; then work autonomously and
  report. He wants to stay on top of the architecture and the key decisions.
- Simple over clever. Abstract only when the pattern has actually emerged.
- Dependencies: add one when it is a popular, standard, meaningful choice that simplifies a
  non-essential part, instead of reimplementing it.
- Styles, animations and isolated algorithms can be delegated, as long as developer docs let him
  review and learn them.
- Code, comments and docs 100% in English. He chats in Spanish (Buenos Aires) or English.
- Work in small PRs with a Before/After description. For this demo he has authorized merging your
  own PRs to `main` once CI is green; he reviews the result on Pages. Never leave `main` broken,
  never force-push it, never change repo settings.

## Verification status (Dec 12, 2026)

- Typecheck, vitest (real Jolt solver in node; NeDO only on coarse meshes, full-res CPU reference
  is too slow) and the production build pass in CI.
- **Nothing has been confirmed in a real browser yet**, for either engine. Fabric presets, style
  dimensions and dress form sizes are educated guesses; tune them by eye.
- Pages needs Settings > Pages > Source: "GitHub Actions" (the owner's click); until then the
  deploy job fails.

## Gotchas

- Node >= 22.12 (on 22.11 npm silently skips rolldown's native binding and Vite won't start).
- `three` is aliased to `three/webgpu` in `vite.config.ts` so there is one copy of three's core.
- Jolt's long-range attachments stop the slip from stretching; dragging past its reach makes it
  swing instead (by design, documented in architecture.md).
- Jolt's vertex layout in the WASM heap is measured at runtime (`getPointer`), not hard-coded.
- Testing WebGPU needs a real GPU: headless Chrome on a box without one returns a null adapter.
