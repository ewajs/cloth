# Architecture

## Goal

A free, public, non-commercial demo that shows a generic nightgown simulated in real time, with a
switch to change the cloth engine live. Engines plug in behind one small interface so new ones can be
added without touching the scene, garments or UI. A later commercial build can drop the
non-commercial engine (NeDO) entirely.

## Stack

- Vite + TypeScript (strict), no UI framework.
- Three.js `WebGPURenderer` (falls back to WebGL 2 when WebGPU is missing).
- Static site on GitHub Pages; no backend.

## Layout

```
src/
  main.ts            app bootstrap and render loop
  scene/             studio, lights, hanger / dress form
  engines/           ClothEngine interface + one folder per engine   (milestone 0+)
  garments/          parametric garment mesh builders                (milestone 0+)
```

## The engine interface (planned shape)

Engines receive an engine-neutral description and own everything engine-specific:

- **Input:** welded simulation mesh (positions + triangles), pinned vertex indices, a fabric preset id.
- **Colliders:** sphere / capsule / plane / box, with kinematic transforms (turntable).
- **Interaction:** grab a surface point and drag it; release.
- **Stepping:** `step(frameDt)`; each engine picks its own substeps.
- **Output:** `bindMesh(cloth, mesh)` rather than returning a positions array, so GPU engines can copy
  buffer to buffer (NeDO) while CPU engines upload from a worker (Jolt).
- **Info:** backend (`webgpu` / `wasm-worker`), capabilities (self-collision, GPU-resident, max
  vertices) and licenses (code, weights, commercial use).

Known leaks, accepted on purpose:

- Material parameters do not map across engines; each engine has its own preset table per fabric.
- Self-collision support differs; it is declared as a capability and shown in the UI.
- Timing differs (GPU on the main thread vs a worker one frame behind); picking uses last frame's render mesh.

## Milestones

0. Scaffold + CI + Pages; `ClothEngine`; NeDO engine; hanging slip nightgown; FPS readout.
1. Jolt engine in a Web Worker (single-threaded build, no COOP/COEP headers needed on Pages); live
   engine switch; per-engine fabric presets; WebGPU detection with fallback to Jolt.
2. Parametric silhouettes (slip, short sleeve, long V-neck), fabrics (satin, modal, cotton, lace),
   dress form on a turntable, touch controls.
3. XPBD engine on WebGPU (distance, bending, collider contact; optional approximate self-collision).
4. Credits and licenses page, NeDO non-commercial note next to the engine switch, polish.
