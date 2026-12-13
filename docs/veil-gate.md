# Veil decision gate

**Branch only, do not merge.** This branch puts [Veil](https://github.com/ewajs/veil), our own XPBD
cloth solver on WebGPU, behind `ClothEngine` as a third engine, so it can be judged side by side
with Jolt (with our self-collision pass) and NeDO. The question from Veil's CLAUDE.md: do its drape
and wind look clearly better? The short answer is at the end ([Verdict](#verdict)).

Measured on Dec 13, 2026 on the M1 Pro (120 Hz display), Chrome, pixel ratio 2, Veil at
`github:ewajs/veil#72c0a2d` (`MAX_COLLIDERS` 64). The branch now pins `146102d`, which adds
per-vertex bending and sewn rest shapes per region: only the shirt and the hoodie were shot again
for that ([Structured parts](#structured-parts-veil-146102d)); the rest of the evidence is from
`72c0a2d`, and nothing else changed between the two for our garments.

## How to look at it

- `?engine=veil` runs Veil; it is in the engine picker as the third engine, after NeDO and Jolt,
  so it is never the default.
- `?engine=veil&compare&vs=jolt` (or `vs=nedo`) puts Veil on the left and the named engine on the
  right. Without `vs`, Veil is compared with NeDO, and NeDO and Jolt with each other as before. `vs`
  is read once at load (the URL is rewritten as the state changes).
- Gate knobs, to try by eye: `&veilBending=mesh` keeps the whole garment's sewn curvature as the
  bending rest shape (default: only the structured parts), `&veilBendScale=10` makes every fabric
  that much stiffer to bend, `&veilBendIterations=2` runs bending twice per substep, and
  `&veilStructure=off` treats collars, cuffs and hoods as plain cloth (as before `146102d`). None
  changed the hanger slip much (see [What Veil needs](#what-veil-needs)).
- The evidence is reproducible: `VEIL_EVIDENCE=fps|sway|shots|clips|tops|backs npx playwright test
  e2e/veil-evidence.e2e.ts --project webgpu` writes into `test-report/veil-gate/` (git-ignored).

## The adapter (`src/engines/veil/`)

- **Dependency:** `@ewajs/veil` from GitHub, pinned to a commit (MIT, builds on install). Simpler
  than a local alias: no path to configure, CI builds it, and the pin is reproducible.
- **Binding:** as in Veil's demo. Veil simulates on three's own `GPUDevice`; after `world.step`
  (one compute submit), one encoder copies each cloth's packed positions and normals from
  `world.output(cloth)` into the mesh's vertex buffers (`copyBufferToBuffer`), then three renders.
  The mesh is not frustum-culled (the CPU never sees the positions). Picking reads
  `world.latestPositions` every 4 frames, as for NeDO.
- **Thread directions:** Veil reads warp and weft from uvs. Cloth's `ClothSpec` has none, so the
  adapter takes the mesh's `uv` attribute and makes per-corner uvs, moving the corners of triangles
  that span the back seam (u jumps 1 → 0) up by one (`cornerUvs`, unit tested).
- **Pins and attachments:** the garments' own pins (strap tops, the tops' shoulder seams, the jeans'
  waistband) with Veil's long-range attachments: tight for wovens, 10% slack for knits (modal,
  jersey, fleece). Grabbing goes to `world.grab`.
- **Colliders:** `{ type }` becomes `{ kind }`; a plane's `offset` becomes `point = normal ·
  offset`; collider friction 0.5. The dress form has 19 colliders, 23 with arms, the legs form 32:
  over Veil's first limit of 16, which the Veil session raised to 64 the same day. The adapter
  throws a clear error if a world ever goes over.
- **Fabrics:** the Veil session's starting points (SI units; bending in N·m), filled in for the
  fabrics it didn't cover, with NeDO's densities so all three engines hang the same mass:

  | Fabric | Density kg/m² | Warp/weft compliance m/N | Shear | Bending N·m | Damping | Friction | Thickness mm | Attachments |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | satin, trim | 0.09 | 1/3000 | 1/30 | 1e-6 | 0.3 | 0.25 | 2 | tight |
  | chiffon (drag 1.2) | 0.05 | 1/1000 | 1/5 | 1e-7 | 0.2 | 0.35 | 1 | tight |
  | modal | 0.13 | 1/400 | 1/10 | 2e-6 | 0.4 | 0.45 | 2 | 10% |
  | cotton | 0.14 | 1/2000 | 1/20 | 1e-5 | 0.4 | 0.5 | 2 | tight |
  | lace (drag 0.6) | 0.07 | 1/1500 | 1/15 | 5e-6 | 0.3 | 0.45 | 2 | tight |
  | velvet | 0.14 | 1/2000 | 1/20 | 8e-6 | 0.6 | 0.7 | 3 | tight |
  | jersey | 0.14 | 1/300 | 1/10 | 3e-6 | 0.5 | 0.5 | 2 | 10% |
  | fleece | 0.2 | 1/500 | 1/10 | 2e-5 | 0.8 | 0.7 | 4 | 10% |
  | denim | 0.2 | 1/5000 | 1/50 | 5e-5 | 1.0 | 0.6 | 3 | tight |

  The session's densities were heavier (chiffon 0.03, jersey 0.18, fleece 0.28, denim 0.4). At 0.03
  the chiffon maxi flew out level in the breeze. Bending is 10–100 times softer than NeDO's `edgeKe`
  for the same fabric (satin 1e-6 against 1e-4). Veil's is calibrated to plate energy, close to
  measured fabric rigidity, and Veil can't reach more than about 3e-5 on our meshes anyway.
- **Wind:** a new optional `ClothEngine.setAirVelocity({ velocity, gustiness })`. The stage's one
  `Breeze` now also gives its breeze as moving air: the same heading (and its slow wander), at a
  mean `BREEZE_AIR_SPEED` of 0.7 m/s, with gustiness 0.75 (the push's own gust depth). Engines that
  have the method get it instead of `setWind`; NeDO and Jolt keep the uniform push. As the Veil
  session advised, Veil makes the gusts itself, so they travel downwind across the cloth, which is
  what makes it flap. Driving the speed from our gust envelope instead would lose that.

## Frame rate

Median over 5 s after 8 s, single stage, pixel ratio 2. 120 is the display's refresh: the panel
can't show headroom above it.

| Garment (vertices) | Veil | Veil, breeze | Jolt | Jolt, breeze | NeDO | NeDO, breeze |
| --- | --- | --- | --- | --- | --- | --- |
| Slip, hanger (1,900) | 120 | 120 | 120 | 120 | 110 | 96 |
| Chiffon maxi, hanger (2,332) | 120 | 120 | 120 | 120 | 89 | 80 |
| Hoodie, hanger (2,372) | 120 | 120 | 120 | 120 | 96–89 | 87 |
| Shirt, hanger (2,354) | 120 | 120 | 120 | 120 | 92 | 81 |
| Jeans, legs form, 32 colliders (2,287) | 120 | 120 | 120 | 120 | 81 | 82 |
| Slip, dress form (1,900) | 120 | 120 | 120 | 120 | 102 | 98 |

Side by side (two worlds, pixel ratio 2): Veil with Jolt holds 118–120 on every garment, Veil with
NeDO 61–93 (the overlay in the shots), which is NeDO's own cost. The jeans' 32 colliders don't show: Veil stays at the cap.
Veil's CPU time per step is 0.10–0.15 ms. Veil is the cheapest of the three here.

## The breeze

How far the breeze moves the cloth's centroid from rest, over 8 s (`VEIL_EVIDENCE=sway`):

| Garment | Veil max / mean | Jolt max / mean | NeDO max / mean |
| --- | --- | --- | --- |
| Slip, hanger | 27.6 / 12.9 cm | 18.1 / 7.9 cm | 19.5 / 10.8 cm |
| Slip, dress form | 9.4 / 5.0 cm | 7.9 / 5.0 cm | 7.8 / 5.1 cm |
| Chiffon maxi, hanger | 46.7 / 27.9 cm | 20.8 / 9.5 cm | 23.0 / 13.0 cm |

At 0.7 m/s the satin slip reads about like the others (a little livelier on the hanger, the same on
the form). Fabrics now differ the way they should: the air pushes on area while gravity pulls on
mass, so the light chiffon blows twice as far as satin. In the other engines every fabric gets the
same push per kilogram. At 1.2 m/s the slip swung 48 cm. The gusts travel, so the hem ripples and
the garment turns, where Jolt and NeDO lean as one piece.

## What it looks like

Screenshots in `test-report/veil-gate/shots/` (`<garment>-veil-vs-<jolt|nedo>-<rest|dragged|breeze-4s|breeze-7s>.png`),
8 s clips in `test-report/veil-gate/clips/` (the camera turns once around both stages), Veil on the
left in all of them.

**Where Veil looks better**

- **Pulled, satin moves like fabric.** Dragging the slip's hem breaks it into many soft, silky
  folds that run up to the strap, and it settles back in waves. Jolt's slip moves like thin card;
  NeDO's is calmer and stiffer. This is the clearest win, in the dragged shots and clips.
- **The breeze is wind, not a tilt.** Faces turn into and out of the flow, gusts run down the cloth
  and the hem flutters. The jeans' legs sway separately.
- **Speed:** 120 fps everywhere, the jeans' 32 colliders included.
- **Jeans** are on par with both: same silhouette, clean break at the base, no crossings.

**Where Veil looks worse**

- **No self-collision, and on the hanger it shows from the front.** With nothing holding the
  panels apart, the front of a hung garment falls through the back:
  - the slip's neckline caves into a V with the back panel showing through;
  - the shirt's front, placket and buttons included, sinks behind its back, so the front view shows
    a plain back with the shirttail outline;
  - the hoodie's sleeves fall inside its body and nearly vanish.

  The physics check counts edges passing through the cloth on tops on the hanger: Veil has 377–1420
  at rest (limit 250), against Jolt's 123 at worst and NeDO's 2.
- **Little structure.** With `72c0a2d` the collar, cuffs and hood shell couldn't be stiffer than the
  rest, so the shirt collar lay flat and the hood was a sheet. `146102d` helps the hood; the collar
  barely changes ([Structured parts](#structured-parts-veil-146102d)).
- **On the dress form** the body hides most of it, but a small dark slit shows at the slip's side,
  where front and back cross.
- **Chiffon in the breeze** may be too much for a product page: it billows out to about 25° in gusts (45° at the session's 30 g/m²).
  That's physically plausible for 50 g/m² chiffon at 1.2 m/s gusts, but more than a "breeze".

## Structured parts (Veil 146102d)

The adapter now passes Cloth's per-vertex `stiffness` as Veil's `bendScale` as it is, and marks the
vertices with stiffness over 1 (collar, cuffs, placket, hood shell) to keep the sewn mesh's bend
(`restBending` as a mask, `restBendingMask`, unit tested); the rest still bends back towards flat.
Shots in `test-report/veil-gate/tops/`, for the shirt and the hoodie on the hanger and on the form:
`<look>-veil-<before|after|after-bend2>.png` (Veil alone, front),
`<look>-veil-vs-jolt-<variant>.png` (with Jolt), and `<look>-back-<veil-variant|jolt-ref>.png`
(the camera turned about 90°, where the hood and the collar's roll show). `before` is
`veilStructure=off`, `after-bend2` is `veilBendIterations=2`.

- **Hood:** the clearest change. Before, the hood was a thin sheet whose edge flipped out; now it
  is rounder and its edge lies tucked, closer to a shell. Jolt's hood still stands out more, as a
  stiff shell.
- **Collar:** on the hanger the points stand a little crisper and the collar rolls a little
  rounder from the side; on the form it reads the same as before (and as flat as Jolt's from the
  front). Small.
- **Two bending passes** (`after-bend2`) look the same as one, for both, so the adapter keeps
  Veil's default of 1.
- **fps:** 120 (the cap) for all four, with one or two bending passes, alone and next to Jolt.
- **Self-collision still decides the look:** turned to the side, the shirt on the hanger shows its
  front placket through the back.

## Tests on this branch

- `e2e/veil.e2e.ts` (6 tests, strict about console errors): Veil in the picker and from a link;
  `?vs=jolt` and `?vs=nedo` comparisons; default partners; the jeans on the legs form (more than 16
  colliders); the breeze reaching Veil as moving air.
- `e2e/physics.e2e.ts` runs every shared check on Veil too: 40 of 45 pass, with the same limits as
  NeDO and Jolt. Penetration is 0.0 mm everywhere; mean stretch is 1.002–1.011; the worst edge is
  1.44 (shirt on a try-on form); the cloth comes to rest (bounce 0.02 cm). The five tops-on-the-hanger
  self-crossing checks fail for lack of self-collision. They are marked `test.fail` for Veil, so they
  flag the day Veil passes them. Last run: 51 passed (`veil.e2e.ts` and the Veil physics checks, the five expected failures included).
- All other specs pass in both projects (61 tests), Veil's addition changing nothing for NeDO and Jolt.

## What Veil needs

In order of what blocks the gate:

1. **Self-collision.** It decides the hanger look: every hung top, and the slip, shows its panels
   passing through each other from the front. Jolt's pass (vertex–triangle push with a capped
   correction, `src/engines/jolt/selfCollision.ts`) is enough to hold panels apart; NeDO does it too.
2. **Per-vertex bending stiffness, with a sewn rest shape per region:** done in `146102d` and wired
   in. The hood is rounder; the collar is still soft (see above).
3. **More bending reach:** `bendIterations` in `146102d`. Two passes changed nothing visible on the
   collar or the hood, so the adapter stays at 1. A collar likely needs more than doubling the
   passes, or a bending model that converges faster.
4. **Shielded air.** Every triangle feels the full flow, so the back panel of a closed garment
   catches as much wind as the front, roughly doubling the push on tubes (the chiffon flying out).
   A cheap occlusion (only faces whose normal points into the flow and are not behind another layer
   along it), or at least a per-cloth wind scale, would keep closed garments from over-reacting.
5. **Grab as a soft patch.** `grab` moves one vertex. NeDO pulls
   a 3 cm patch with a spring and a force cap, which reads more like fingers on fabric.
6. **GPU timing in `FrameStats`** (timestamp queries when available), so a 120 Hz display doesn't
   hide the headroom.
7. Already fixed the same day: `MAX_COLLIDERS` 16 → 64 (the legs form needs 32).

On Cloth's side, `ClothSpec` could carry uvs (the adapter reads them from the mesh) and the
`?vs=` choice could become part of `AppState` if a third engine ships.

## Verdict

**Not clearly better yet.** Veil's motion is the best of the three: a pulled slip folds like
silk, and its breeze is real moving air with travelling gusts, at 120 fps where NeDO runs at 80–110.
On the dress form and for the jeans it is on par. But on the hanger, where a shop shows most garments,
its panels and sleeves visibly pass through each other at rest. A seller would see that before the
motion. Per-vertex bending (`146102d`) gives the hood some body, but the collar is still soft. Once
self-collision is in, the gate is worth running again: this branch reproduces all the evidence in
about 15 minutes.
