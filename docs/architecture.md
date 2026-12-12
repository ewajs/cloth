# Architecture

## Goal

A free, public, non-commercial demo that shows a generic nightgown simulated in real time, with a
switch to change the cloth engine live. Engines plug in behind one small interface so new ones can be
added without touching the scene, garments or UI. A later commercial build can drop the
non-commercial engine (NeDO) entirely.

## Stack

- Vite + TypeScript (strict). UI is a single [Lit](https://lit.dev) web component (no app framework).
  Lit is used without decorators: Vite 8 does not transpile standard decorators and browsers do not
  run them yet, so reactive properties use `static properties` + `declare`.
- Three.js `WebGPURenderer` (falls back to WebGL 2 when WebGPU is missing).
- Static site on GitHub Pages; no backend.

## Layout

```
src/
  main.ts            bootstrap: renderer, camera controls, panel wiring, render loop
  showcase.ts        what is on stage: active engine + garment; live engine switch
  fabrics.ts         fabric looks (render side) and color swatches
  engines/
    types.ts         ClothEngine / EngineFactory interfaces (the only thing the app talks to)
    registry.ts      list of engines in order of preference; first supported one is the default
    nedo/            NeDO: tiny factory (index.ts) + lazily loaded engine and weights
  garments/          parametric garment mesh builders (engine-neutral)
  scene/             studio, hanger, garment render mesh
  interaction/       pointer picking and dragging of the cloth
  ui/                <cloth-panel> Lit component
test/                test helpers (read nedo-web-sim's packaged weights)
```

### Data flow

1. `registry.ts` lists `EngineFactory`s. Each has static `info` (name, backend, requirement,
   licenses) and a cheap `isSupported()`; heavy code loads only in `create()`.
2. `Showcase.useEngine()` creates the engine, adds a floor collider, builds the garment (`buildSlip`)
   and its render mesh, and hands both to `engine.addCloth()`. The engine binds the mesh and keeps
   it updated in `step()` (NeDO copies GPU buffer to GPU buffer, no CPU readback).
3. Picking uses `engine.latestPositions()`, a CPU snapshot a few frames old, because GPU engines
   never write positions back into the render geometry.

### Engine selection

- Default: first supported engine in `ENGINES` (NeDO when WebGPU is available, Jolt otherwise once
  it lands). Unsupported engines stay visible in the panel with how to get them (e.g. which
  browsers have WebGPU, and to leave Instagram's in-app browser).
- Switching is live: the new engine loads in the background, then replaces the old one and the
  cloth starts from rest. Changing fabric rebuilds the cloth in the same engine; color is render-only.

### NeDO weights

The FP16 checkpoint is imported from the `nedo-web-sim` npm package as a Vite asset
(`?url`), so it ships as a separate ~227 KB file fetched only when NeDO is picked. The package's own
`dist/weights/index.js` inlines every checkpoint as base64 (~5 MB of JS); `vite.config.ts` redirects
it to `engines/nedo/weightsModuleStub.ts` so none of that reaches the bundle.

## The engine interface

Engines receive an engine-neutral description and own everything engine-specific:

- **Input:** welded simulation mesh (positions + triangles), pinned vertex indices, a fabric preset id.
- **Colliders:** plane and sphere today; capsule / box with kinematic transforms come with the
  dress form (milestone 2).
- **Interaction:** grab a surface point and drag it; release.
- **Stepping:** `step(frameDt)`; each engine picks its own substeps.
- **Output:** `addCloth(spec, mesh)` binds the render mesh rather than returning a positions array,
  so GPU engines can copy buffer to buffer (NeDO) while CPU engines upload from a worker (Jolt).
- **Info:** backend (`webgpu` / `wasm-worker`), required browser feature, capabilities
  (self-collision) and licenses (code, weights, commercial use). The panel shows the weights note
  next to the engine (NeDO: non-commercial research use only).

Known leaks, accepted on purpose:

- Material parameters do not map across engines; each engine has its own preset table per fabric.
- Self-collision support differs; it is declared as a capability and shown in the UI.
- Timing differs (GPU on the main thread vs a worker one frame behind); picking uses last frame's render mesh.

## Milestones

0. Scaffold + CI + Pages; `ClothEngine`; NeDO engine; hanging slip nightgown; panel; FPS readout.
1. Jolt engine in a Web Worker (single-threaded build, no COOP/COEP headers needed on Pages);
   per-engine fabric presets; automatic fallback to Jolt without WebGPU.
2. Parametric silhouettes (slip, short sleeve, long V-neck), fabrics (satin, modal, cotton, lace),
   dress form on a turntable, touch controls.
3. XPBD engine on WebGPU (distance, bending, collider contact; optional approximate self-collision).
4. Credits and licenses page, polish.
