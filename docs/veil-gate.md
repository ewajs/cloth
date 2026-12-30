# Veil decision gate

**Decided: Veil is the default engine on WebGPU** (owner, Dec 14, 2026). This is the record of the
gate that led there. Merging Veil into `main` removed what only the gate needed: the URL knobs
(`veilUntangle`, `veilThickness`, `veilBendFloor`, `veilGrabRadius` and the others), `?vs=` (now
`?compare=<engine>`), `?dumpVeil`, `e2e/veil-evidence.e2e.ts` and its probes. The commands and paths
below refer to the `veil-gate` branch, which keeps them.

The gate branch put [Veil](https://github.com/ewajs/veil), our own XPBD
cloth solver on WebGPU, behind `ClothEngine` as a third engine, so it could be judged side by side
with Jolt (with our self-collision pass) and NeDO. The question from Veil's CLAUDE.md: do its drape
and wind look clearly better?

The branch pins Veil `c21f22c` (self-collision, untangling with seam junctions, sheltered insides, a soft grab, GPU
timing). The [final gate](#final-gate-veil-c21f22c-bending-floor-chiffon-drag-fix) below is the
current answer. The [gate with untangling](#gate-with-untangling-veil-2f51860) and the sections after it (the rerun with self-collision, `f8378c3`; the first run, Veil `72c0a2d`, no self-collision; the structured-parts step, `146102d`) are kept for the history.

All measured on Dec 13–14, 2026 on the M1 Pro (120 Hz display), Chrome, pixel ratio 2.

## Final gate (Veil c21f22c, bending floor, chiffon drag fix)

Measured on Dec 14, 2026 on the M1 Pro (120 Hz), Chrome, pixel ratio 2, on veil-gate with main
merged in (#124, rest shapes without crossings): Veil `c21f22c` with untangling on, the full bending
floor (B ≥ ρ g h³) and the corrected chiffon preset (drag 0.5, lift 0.25 instead of drag 1.2).
Evidence: `test-report/veil-gate/final/` (shots of the six setups at rest, dragged and in the
breeze at 4 s and 7 s next to Jolt and NeDO; tops front and back; clips; fps; the seven-top probe)
and `final/chiffon-fix/` (the chiffon, satin and lace maxis after the drag fix).

### Verdict

**Veil is now at least as good as Jolt and NeDO everywhere, and better at what makes cloth read as
cloth: it folds, it sways and it stays whole after a pull, at Jolt's frame rate.** The one place it
is not clean is the hoodie's hood seam.

- **Look:** at rest it drapes like NeDO (soft folds, the satin hangs close) where Jolt is smoother
  and stiffer. Dragged, it makes a real diagonal fold that turns back over itself (slip, chiffon
  maxi), where Jolt barely moves and NeDO bends as a sheet. Tops and jeans hold their shape and
  match Jolt's silhouette; the shirt collar and the hoodie's rib read as well as in Jolt.
- **Motion:** in the breeze it leans, sways and settles by 7 s; the satin curves at the hem, the
  chiffon now sways like a light fabric and comes back (it stood out like a sail before the fix),
  lace sways a little less than chiffon. Jolt sways less; NeDO leans similarly but keeps moving.
- **Holding together** (crossings at rest / in the breeze / after a pull):
  jersey tee 0/0/0, cotton tee XL 0/0/0, fitted tee 0/0/0, cotton shirt 4/4/1, chiffon shirt XS
  1/12/1 (210 in the breeze before the drag fix), chiffon maxi 0/0/0 (57 in the breeze before),
  hoodie 32/30/33. All 52 physics e2e tests pass on Veil (none marked).
- **Cost:** Veil alone runs at 120 fps on every setup (112 on the hoodie and the satin shirt in
  the breeze), with a GPU step of 2.4–5.2 ms (7.1 ms for the satin shirt in the breeze); the hoodie
  went from 17–21 ms at `2f51860` to 4.7–5.1 ms. Untangling costs 0–2 ms (4 ms on the satin shirt in the breeze). Jolt: 120 fps
  everywhere (CPU). NeDO: 81–114 fps.
- **Known gaps:**
  - the hoodie's hood seam: 30–33 crossings between the hood and the body panels, all near the
    junction (a seam problem in our mesh or in Veil's seam rule, not loose layers);
  - the shirt collar keeps 1–4 crossings;
  - chiffon was wrong until this run: drag 1.2 at 50 g/m² made the wind as strong as its weight.
    Now drag/density is 10, about satin's 11. Lace (0.6 / 0.07, 8.6) was already fine; I only set
    its lift to 0.3, half its drag, like Veil's defaults;
  - presets tuned by eye on one machine; not tried on a phone (WebGPU required, like NeDO).

### Shots for the decision

1. Slip on the hanger, dragged, Veil vs Jolt: the fold Jolt can't make.
   `test-report/veil-gate/final/shots/slip-hanger-veil-vs-jolt-dragged.png`
2. Slip on the hanger at rest, Veil vs NeDO: drape side by side.
   `test-report/veil-gate/final/shots/slip-hanger-veil-vs-nedo-rest.png`
3. Slip on the form in the breeze (4 s), Veil vs Jolt.
   `test-report/veil-gate/final/shots/slip-form-veil-vs-jolt-breeze-4s.png`
4. Chiffon maxi in the breeze (4 s) after the fix, Veil vs NeDO.
   `test-report/veil-gate/final/chiffon-fix/shots/chiffon-maxi-hanger-veil-vs-nedo-breeze-4s.png`
5. Chiffon maxi in the breeze (7 s), before and after the fix, Veil vs Jolt.
   `test-report/veil-gate/final/shots/chiffon-maxi-hanger-veil-vs-jolt-breeze-7s.png` and
   `test-report/veil-gate/final/chiffon-fix/shots/chiffon-maxi-hanger-veil-vs-jolt-breeze-7s.png`
6. Satin maxi in the breeze (7 s), to compare with 5.
   `test-report/veil-gate/final/chiffon-fix/shots/satin-maxi-hanger-veil-vs-jolt-breeze-7s.png`
7. Hoodie on the form, Veil vs Jolt.
   `test-report/veil-gate/final/tops/hoodie-form-veil-vs-jolt-untangle.png`
8. Shirt on the hanger in the breeze (7 s), Veil vs NeDO.
   `test-report/veil-gate/final/shots/shirt-hanger-veil-vs-nedo-breeze-7s.png`

## Gate with untangling (Veil 2f51860)

Veil PR #11 adds an untangling pass: every substep, an edge that pierces a nearby triangle pushes
the two apart along the triangle's normal, and those vertices skip that substep's contacts. It is on
by default; `?veilUntangle=0` turns it off on this branch. Measured on Dec 13, 2026 on the M1 Pro,
Chrome, pixel ratio 2, on main with #119–#122 (flat layers built apart, part clearance). Evidence:
`test-report/veil-gate/untangle/` (shots, tops, clips, fps, probe, first-cross).

### Verdict

**Clearly better on how tops hold together and on moving air, but not yet clearly better overall:
the hoodie got slow and stretched.** For the owner:

- **What now beats Jolt and NeDO:**
  - Layers no longer stay crossed after a pull: the jersey tee, the cotton shirt and the chiffon
    shirt end at 0–14 crossings where Jolt leaves about 100 on the jersey tee. Every Veil test on
    this branch now passes without its marks, including the five tops that were expected to fail.
  - The shirt on the hanger reads as a real shirt, collar and placket in place, and looks as good
    as Jolt's at rest.
  - The breeze still moves the slip and the chiffon maxi like air, which neither other engine does.
- **What's still wrong:**
  - **The hoodie** costs 17–21 ms of GPU per frame with untangling (4–6 ms without), so it runs at
    43–51 fps and the adaptive resolution drops to 1–1.25. Its worst edge also stretches to 2.45 after a
    pull and 3.26 in the breeze (1.28–1.41 without untangling).
  - **The cotton tee XL** still crosses: 121 at rest, 160 after a pull. Most of that is ours: its
    cut already passes the sleeves through the body at the underarm (105 sleeve-body crossings in
    the positions handed to Veil; the jersey tee's cut has 26). Our part clearance (#122) keeps
    sleeve vertices clear of the body, not sleeve edges out of it.
  - **A held pull** still bunches the slip into a twisted lump at the grab point while it's held,
    as before untangling. It drapes well once let go.
- **The cost:** 0.3–2 ms more GPU per frame on every other setup (all still at 118–120 fps), and 4×
  on the hoodie.
- **When to look again:** once the hoodie's cost and stretch with untangling are fixed in Veil, and
  our tee cut no longer crosses itself (a small main PR: no crossings in any hanger top's rest
  shape, as a unit test).

### After the rest-shape fix (#124), Veil c21f22c

Main's hanger tops no longer start crossed (#124: the tees' sleeves clear the body's side; only the
shirt's collar keeps a few crossings over the shoulder seams), and Veil `c21f22c` treats seam
junctions as neighbors. The same probe as below, untangling on, with the fitted tee added
(`test-report/veil-gate/c21f22c/probe/`):

| Top on the hanger | Worst edge: rest / breeze / pull | Crossings: rest / breeze / pull | Before (2f51860, untangling on) |
| --- | --- | --- | --- |
| Tee, jersey | 1.94 / 1.45 / 1.79 | 0 / 0 / 2 | 1.34 / 1.52 / 2.30, 0 / 0 / 0 |
| Tee, cotton, XL | 2.26 / 2.06 / 2.86 | **0 / 0 / 26** | 2.32 / 2.08 / 2.73, 121 / 85 / 160 |
| Tee, fitted, jersey | 1.16 / 1.28 / 2.44 | 0 / 0 / 0 | (new) |
| Hoodie, fleece | **1.23 / 1.22 / 1.89** | 33 / 32 / 33 | 1.76 / 3.26 / 2.45, 19 / 29 / 25 |
| Shirt, cotton | 1.31 / 1.30 / 1.43 | 4 / 4 / 4 | 1.29 / 1.32 / 1.48, 0 / 4 / 0 |
| Shirt, chiffon, XS | 1.84 / 1.47 / 1.35 | 38 / 12 / 4 | 1.83 / 1.74 / 2.04, 7 / 105 / 14 |

One run each. The cotton tee XL no longer crosses at rest or in the breeze. The hoodie no longer
over-stretches with untangling (worst 1.89 after the pull, from 2.45, and 1.22 in the breeze, from
3.26), though about 33 crossings stay. All 30 Veil tests on the hanger pass.

**The grab lump** (`test-report/veil-gate/grab/`, with a README for the Veil session): pulling one
vertex the same way each run, the slip's hem bunches into a fold under the hand at the default
0.05 m grab radius (38 crossings at most while held, none after release). At 0.03 m the pinch is
smaller (28, none after). With untangling off it becomes a twisted knot that stays crossed (353
while held, 331 after release).

### A bending floor (the grab lump)

The Veil session traced the grab lump to satin's bending, not the grab patch. A `bendCompliance` of
1e6 is B = 1e-6 N·m, a bending length of about 1 cm on a mesh whose median edge is 2.5 cm. So bunched
cloth can only fold in one-triangle creases, which look like crumpled paper. Their rule (Veil's
guide, "The other limit: folds finer than a triangle") is B ≥ ρ g h³, with h the mesh's median
edge. The adapter now clamps each cloth's `bendCompliance` to at most `1 / (ρ g h³)`
(`bendComplianceFloor` and `medianEdgeLength` in `convert.ts`, with unit tests). Fabrics already
stiffer keep their own bending, and `?veilBendFloor=0` turns the floor off.

The floor stiffens almost every fabric, not only satin. Bending, as a multiple of the fabric's own,
by mesh (median edge):

| Fabric | Slip, hanger (2.50 cm) | Slip, form (2.53 cm) | Maxi, hanger (2.71 cm) | Shirt (2.23 cm) | Tee (2.46 cm) | Hoodie (2.29 cm) |
| --- | --- | --- | --- | --- | --- | --- |
| Satin, lace trim | ×13.9 | ×14.3 | ×17.6 | ×9.8 | ×13.2 | ×10.6 |
| Chiffon | ×77 | ×79 | ×98 | ×55 | ×73 | ×59 |
| Modal | ×10.0 | ×10.3 | ×12.7 | ×7.1 | ×9.5 | ×7.7 |
| Jersey | ×7.2 | ×7.4 | ×9.1 | ×5.1 | ×6.8 | ×5.5 |
| Velvet | ×2.7 | ×2.8 | ×3.4 | ×1.9 | ×2.6 | ×2.1 |
| Cotton, lace | ×2.2 | ×2.2 | ×2.7 | ×1.5 | ×2.0 | ×1.6 |
| Fleece | ×1.5 | ×1.6 | ×2.0 | ×1.1 | ×1.5 | ×1.2 |
| Denim | unchanged | unchanged | unchanged | unchanged | unchanged | unchanged |

**The grab repro**, the same vertex and recorded drag as above (`test-report/veil-gate/floor/grab/`):

| Variant | Most crossings while held | After release | Worst edge while held | GPU ms while held |
| --- | --- | --- | --- | --- |
| Floor, radius 0.05 | **2** | 0 | 1.11 | 3.1–3.9 |
| Floor, radius 0.03 | 28 | 0 | 1.17 | 2.6–3.3 |
| No floor, radius 0.05 | 73 | 0 | 1.65 | 4.4–17 |
| No floor, radius 0.03 | 9 | 2 | 1.18 | 4.4–4.6 |

With the floor at the default radius, the held slip makes one soft, believable fold under the hand
where it used to bunch into crumpled facets. The radius makes no difference to the look anymore; at
0.03 the grabbed patch is smaller and the cloth catches a little more.

**How it looks** (`test-report/veil-gate/floor/shots/`, Veil next to Jolt and NeDO, at rest, dragged
and in the breeze):

- **Satin** still reads as satin: the dragged slip falls in broad, silky folds, the slip on the
  form flares softly in the breeze, and the satin shirt hangs smoothly. Nothing looks stiff.
- **Chiffon** is the one to watch. Its bending is 55–98× its own, and in the breeze the maxi now
  billows as broad panels, with fewer of the fine ripples chiffon should have. A finer mesh for
  chiffon would let it keep its own bending.

All 52 Veil e2e tests pass with the floor on.

### Crossings and the worst edge, untangling on vs off

The five-top probe (`VEIL_EVIDENCE=dump`): no drag for 12 s, breeze off and on, then a quick pull
(4 s to settle, one 0.4 s tug, 8 s to recover). Crossings are counted beyond the cut's own.

| Top on the hanger | Untangle | Worst edge: rest / breeze / pull | Crossings: rest / breeze / pull |
| --- | --- | --- | --- |
| Tee, jersey | on | 1.34 / 1.52 / 2.30 | **0 / 0 / 0** |
| | off | 1.41 / 1.57 / 2.26 | 58 / 99 / 70 |
| Tee, cotton, XL | on | 2.32 / 2.08 / 2.73 | 121 / 85 / 160 |
| | off | 2.14 / 1.86 / 2.12 | 220 / 184 / 265 |
| Hoodie, fleece | on | 1.76 / **3.26** / **2.45** | 19 / 29 / 25 |
| | off | 1.28 / 1.28 / 1.41 | 25 / 23 / 24 |
| Shirt, cotton | on | 1.29 / 1.32 / 1.48 | **0 / 4 / 0** |
| | off | 1.27 / 1.28 / 1.87 | 10 / 16 / 28 |
| Shirt, chiffon, XS | on | 1.83 / 1.74 / 2.04 | **7 / 105 / 14** |
| | off | 1.53 / 1.62 / 1.64 | 232 / 508 / 377 |

One run each. On the jersey tee the pull's worst edge is the grabbed patch, 2.3 either way; on the
cotton tee XL and the hoodie untangling raises it.

**First crossings on the tees** (`VEIL_EVIDENCE=first-cross`, `test-report/veil-gate/untangle/first-cross/`):
the jersey tee never passes 10 sleeve-body crossings in 12 s. The cotton tee XL has 132 at the first
snapshot (0.13 s after the engine runs), so the file holds the spec and those positions but no
earlier snapshot. They come from the cut: its rest shape crosses itself 118 times (sleeve through
body 105, sleeve through sleeve 8, body through body 5), and untangling moves those crossing edges
onto neighboring triangles, where they count as new.

### Frame rate and solver time, untangling on vs off

Single stage, median over 5 s after 8 s. Every setup not listed ran at 118–120 fps both ways.

| Garment (vertices) | Solver GPU, on | breeze, on | Solver GPU, off | breeze, off |
| --- | --- | --- | --- | --- |
| Slip, hanger (1,900) | 3.87 ms | 4.13 ms | 3.01 ms | 2.75 ms |
| Shirt, hanger (2,280) | 4.72 ms | 6.55 ms | 2.75 ms | 3.15 ms |
| **Hoodie, hanger (2,336)** | **16.97 ms, 51 fps** | **20.97 ms, 43 fps** | 4.06 ms | 6.03 ms |
| Chiffon maxi, hanger (2,332) | 3.47 ms | 4.59 ms | 2.29 ms | 2.95 ms |
| Slip, dress form (1,900) | 2.82 ms | 2.88 ms | 2.36 ms | 2.75 ms |
| Shirt, dress form (2,354) | 3.47 ms | 4.46 ms | 2.23 ms | 2.62 ms |
| Jeans (2,287) | 2.36 ms | 3.28 ms | 2.10 ms | 2.62 ms |

With untangling the hoodie drops the pixel ratio to 1.25 (1 in the breeze); every other setup keeps 2.

### Tests on this branch

The five tops on the hanger in `e2e/physics.e2e.ts` (settle, the quick pull, 4 s of breeze; at most
250 crossings and a worst edge under 2) pass for Veil four runs in a row, so their `fail` and
`fixme` marks are gone, and every Veil e2e test on the branch passes (23). The probe's hoodie
reaches 3.26 in a 12 s breeze from load, longer than the test's 4 s, so the hoodie may still fail
the test after a longer breeze.

## Rerun with self-collision (Veil f8378c3)

### Verdict

**Closer, and better on the hanger at rest, but not yet clearly better overall.** For the owner:

- **What now beats Jolt and NeDO:** a satin slip on the hanger now hangs like a real slip, front
  and back apart, with soft folds. A pull holds a 5 cm patch and drapes in broad, silky folds; Jolt
  moves like card, NeDO is stiffer. The breeze is moving air: it ripples and turns the cloth, and
  the light fabrics move most. The shirt on the hanger now reads as a shirt, front placket and
  buttons in front, its back clean from the side.
- **What still holds it back:**
  - layers tangle after a quick pull and stay crossed;
  - the hoodie looks wrong on the hanger: its hood hangs as a strip, and a stretched edge reaches
    2.4-3 times its length (self-collision's 4 mm fleece thickness pushing apart the flat sleeves'
    layers, which are 2.4 mm apart as cut; see "The hoodie's stretched edge" below);
  - the chiffon shirt crosses itself even at rest;
  - the hoodie costs 106 fps.

  A seller trying the demo pulls the cloth first, and tangled layers show.
- **When to look again:** once the pull no longer leaves layers crossed and the hoodie is fixed.
  Everything else is at or past the bar. This branch reproduces all the evidence in about 40 min.

### Crossing edges (the gate's count)

Edges passing through the cloth itself on a top on the hanger, beyond those already in the cut
(`e2e/physics.e2e.ts`: settle 5 s, the quick sideways pull of the hem, then 4 s of breeze; limit
250). Two or three runs each: the count after the pull varies a lot from run to run.

| Top on the hanger | Veil at rest | Veil after the pull and breeze | Veil before self-collision, at rest | Jolt, worst | NeDO, worst |
| --- | --- | --- | --- | --- | --- |
| Tee, jersey | 0–8 | 536–760 | 610 | 123 | 2 |
| Tee, cotton, XL | 2–15 | 217–380 | 377 | | |
| Shirt, cotton | 1–4 | 213–278 | 636 | | |
| Shirt, chiffon, XS | 348–514 | 1486–2366 | 1420 | | |
| Hoodie, fleece | fails first: worst edge 2.4–3.4 (limit 2) | | 870 | | |

At rest, self-collision works: the tees and the cotton shirt are as clean as NeDO. The crossings
come from the pull. A probe (`VEIL_EVIDENCE=probe`, `test-report/veil-gate/probe*.log`) found the
breeze alone adds few (0–5 on the tee and the shirt). The physics check's quick pull (150 px in a
few frames) leaves 230–650 crossings 2 s later, against 510–830 with self-collision off
(`probe3.log`). The layers pass through each other faster than self-collision can stop them (Veil's
stated limit is about 3.5 m/s closing speed), and once crossed they stay crossed. A 2 mm thickness
for every fabric (`&veilThickness=2`) helps: 136–420 after the pull, and the hoodie at rest drops
from 242–379 crossings to 22–36.

Earlier probe variants were wrong: the app rewrites the URL to its state before the lazily loaded
engine reads the gate's knobs, so every load after the first in a probe ran with the defaults
(fixed: `main.ts` keeps the URL as loaded). The numbers above are from the fixed probe.

### The hoodie's stretched edge

Measured from load with no drag (`VEIL_EVIDENCE=dump`, sampled every 4 frames for 12 s, hoodie S on
the hanger):

| Veil | Self-collision | Worst edge, breeze off | Worst edge, breeze on |
| --- | --- | --- | --- |
| `f8378c3` | on (4 mm fleece) | 8.6, over 2 from the first sample (1.5 s after load) | 6.4, over 2 from the first sample (2.3 s) |
| `f8378c3` | off | 1.27 | 1.21 |
| `f8378c3` | on, 2 mm | 1.47 in one run, 3.2 in the probe | 1.74 |
| `146102d` | (none) | 1.22 | 1.20 |

The edges over 2 are the shortest in the mesh: ring edges at the sides of the sleeves, which are cut
flat for the hanger, so front and back lie 2.4–3.6 mm apart (the mean edge is 23 mm). The fleece's
4 mm thickness pushes the two layers apart, and those short edges stretch to 8 times their length
(2 cm). So it isn't the bending change: `146102d` is as clean as `72c0a2d`. Either Veil skips
self-collision between vertices that are close at rest (within the thickness), or our sleeves are cut
at least the thickness apart. The exact spec handed to Veil, with the edge and its timing, is in
`test-report/hoodie-veil-spec.json`, and the chiffon shirt XS's in
`test-report/chiffon-shirt-xs-veil-spec.json` (in the main checkout; git-ignored).

The chiffon shirt XS never goes over 2 (worst 1.74 still, 1.92 in the breeze), but it holds 544
crossings 12 s after load with no pull: sleeve with itself 196, collar through the panels 115, body
front through body back 78, body with sleeve 88, panels with sleeves 42.

### After the layer gap (#119)

Main now builds flat double layers 1.5 times the thickest fabric apart (hoodie 6 mm, tee and
shirt 3 mm) and parts the shirt collar's ends. The same dump, every fabric at one thickness
(`&veilThickness=4` or `2`), from load with no drag (`test-report/veil-gate/after-gap/`):

| Top on the hanger | Thickness | Worst edge, breeze off | Worst edge, breeze on | Crossings after 12 s, breeze off / on |
| --- | --- | --- | --- | --- |
| Hoodie, fleece, S | 4 mm | 4.07 (was 8.6) | 6.77 (was 6.4) | 199 (was 379) / 441 |
| Hoodie, fleece, S | 2 mm | 2.74 | 2.80 | 48 / 79 |
| Chiffon shirt, XS | 4 mm | 3.24 | 2.93 | 203 / 263 |
| Chiffon shirt, XS | 2 mm | 1.45 | 2.95 | 181 / 449 |

Better at rest, not fixed. The edges over 2 are still the sleeves' shortest (2.1–2.5 mm), now on
one layer beside the fold: the sleeve's rings are spaced evenly by angle around a 4:1 flattened
ellipse, so the vertices crowd at the fold. Spacing the flat sleeves' rings along the outline (as
the flat body already is) would remove those short edges; that is the next step on our side. That
the hoodie stretches at 4 mm with a 6 mm gap also suggests Veil keeps pairs about twice the
thickness apart (a thickness per vertex); worth confirming with the Veil session.

### After even sleeve rings (#120)

Main now spaces flat sleeves' rings along their outline and keeps flat layers twice the thickest
fabric apart (hoodie 8 mm, tee and shirt 4 mm): no edge on a hanger top is under 5 mm. Veil also
asks for even edges now (`evenEdges: true`), so the flat body's columns are spaced along the
outline too; with columns by angle, 2.3 mm edges stayed at the armholes. The same dump
(`test-report/veil-gate/after-rings-even/`):

| Top on the hanger | Thickness | Worst edge, breeze off | Worst edge, breeze on | Crossings after 12 s, breeze off / on |
| --- | --- | --- | --- | --- |
| Hoodie, fleece, S | 4 mm | 1.37 (was 8.6) | 1.37 | 15 / 14 (was 379) |
| Hoodie, fleece, S | 2 mm | 1.36 | 1.29 | 28 / 49 |
| Chiffon shirt, XS | 4 mm | 1.38 | 1.45 | 138 / 181 |
| Chiffon shirt, XS | 2 mm, two runs | 1.76–1.82 | 1.34–1.75 | 235–852 / 474–895 |
| Chiffon shirt, XS | its own 1 mm | 1.70 | 1.41 | 618 / 1409 |

The stretched edge is gone: nothing reaches 2 at rest or in the breeze. The hoodie hangs with
almost no crossings. The chiffon shirt still crosses itself, most at its own 1 mm (sleeves with
themselves, the collar through the panels) and least at 4 mm; a thicker contact for light, thin
fabrics would help there.

### Contact thickness (#121)

Veil's `material.thickness` is a contact distance, not a visual one. Main now has
`contactThickness` (the fabric's thickness, never under 3 mm) and builds flat layers twice the
garment's largest one apart (tee and shirt 6 mm, hoodie 8 mm), and the adapter passes it to Veil
instead of its own per-fabric thickness. No thickness forced, from load with no drag
(`test-report/veil-gate/contact/`):

| Top on the hanger | Contact thickness | Worst edge, breeze off | Worst edge, breeze on | Crossings after 12 s, breeze off / on |
| --- | --- | --- | --- | --- |
| Tee, jersey | 3 mm | 1.69 | 1.62 | 86 / 95 |
| Tee, cotton, XL | 3 mm | 2.58 (one sample at 1.5 s, then under 2) | 1.91 | 245 / 95 |
| Hoodie, fleece | 4 mm | 1.40 | 1.36 | 15 / 14 |
| Shirt, cotton | 3 mm | 1.31 | 1.27 | 7 / 8 |
| Shirt, chiffon, XS (two runs) | 3 mm | 1.31–1.43 | 1.42–1.45 | 150–154 / 418–734 |

The chiffon shirt at rest drops from 618 crossings (at its own 1 mm) to about 150, mostly the collar
through the panels; the breeze still tangles it. The hoodie and the cotton shirt barely cross. The
tees cross where the sleeves lie against the body (body with sleeve: 71 of the jersey's 86, 186 of
the cotton XL's 245), and the cotton XL's sleeve root stretches past 2 for a moment while it settles.

In the tests, the cotton shirt and the cotton tee sit on the limit after the pull (they pass in some
runs and fail in others), so they are marked `fixme` for Veil. The jersey tee, the chiffon shirt and
the hoodie fail every time and are marked as expected failures; a pass flags them.

### Clearance between parts (#122)

Veil exempts any two parts of one cloth that start within its contact thickness, sleeve against body
included. Main now starts a flat top's sleeves, hood and collar 1.2 layer gaps clear of the body and
the panels (`clearOf`). Before #122 they started as close as 0.2 mm (the tee's underarm), 3.8 mm (the
hood on the back) and 0.9 mm (the shirt's collar). No thickness forced, from load with no drag
(`test-report/veil-gate/clearance/`):

| Top on the hanger | Worst edge, breeze off | Worst edge, breeze on | Crossings after 12 s, breeze off / on | Before (#121) |
| --- | --- | --- | --- | --- |
| Tee, jersey | 1.40 | 1.53 | 40 / 88 | 1.69 / 1.62, 86 / 95 |
| Tee, cotton, XL | 1.81 | 2.16 | 133 / 200 | 2.58 / 1.91, 245 / 95 |
| Hoodie, fleece | 1.37 | 1.29 | 24 / 17 | 1.40 / 1.36, 15 / 14 |
| Shirt, cotton | 1.27 | 1.27 | 9 / 13 | 1.31 / 1.27, 7 / 8 |
| Shirt, chiffon, XS (two runs) | 1.42–1.61 | 2.03–2.56 | 100–225 / 415–446 | 1.31–1.43 / 1.42–1.45, 150–154 / 418–734 |

At rest, the tees cross about half as much and the cotton XL's sleeve root no longer spikes when it
settles. Body against sleeve is still the main pair (65 + 40 of the cotton XL's 133, 38 of the
jersey's 40), so the sleeves start clear but sink onto the body and through it under gravity. The
hoodie and the cotton shirt are unchanged. In the breeze, the chiffon shirt's collar now catches
in the panels: a 7 mm collar edge passes 2× at 4.3 s and reaches 2.56 at 10.5 s, with collar against
panels the largest pair (47–70). The cotton XL's breeze-on crossings rise from 95 to 200. One run
each (two for chiffon), and these numbers are noisy from run to run, so the breeze rows show where to
look, not a settled regression.

### Frame rate and solver time

Median over 5 s after 8 s, single stage, pixel ratio 2. "Solver GPU" is Veil's own compute time per
frame from timestamp queries (`world.stats.gpuMs`, now in the `?debug` overlay as `step (GPU)` for
engines that measure it). The frame budget at 120 Hz is 8.3 ms.

| Garment (vertices) | Veil fps | Solver GPU | breeze fps | breeze solver GPU | Jolt fps | NeDO fps |
| --- | --- | --- | --- | --- | --- | --- |
| Slip, hanger (1,900) | 120 | 3.5 ms | 120 | 3.2 ms | 120 | 112 / 104 |
| Chiffon maxi, hanger (2,332) | 120 | 2.6 ms | 120 | 3.3 ms | 120 | 85 / 85 |
| Hoodie, hanger (2,372) | **106** | 4.8 ms | **106** | 7.5 ms | 120 | 94 / 79 |
| Shirt, hanger (2,354) | 120 | 3.2 ms | 120 | 4.6 ms | 120 | 92 / 82 |
| Jeans, 32 colliders (2,287) | 120 | 2.7 ms | 120 | 3.3 ms | 120 | 84 / 120 |
| Slip, dress form (1,900) | 120 | 2.7 ms | 120 | 2.8 ms | 120 | 100 / 98 |

Self-collision raised the solver from about 1.3 ms (the Veil session's figure without it) to
2.6–3.5 ms, and the breeze to 3.2–7.5 ms; the hoodie is the heavy case. Side by side with Jolt, Veil
holds 120 except the hoodie (83 fps, 13 ms solver). Side by side with NeDO the two share the GPU and
the adaptive resolution drops the tops to pixel ratio 1.25–1.5 (49–87 fps).

### The breeze

The insides now catch a fifth of the wind (`innerWind` 0.2: our garments wind counter-clockwise
from outside, checked by `winding.test.ts`). That took about 40% off the push on a closed garment,
so the air is now 0.85 m/s (was 0.7). Centroid sway over 8 s, max / mean:

| Garment | Veil | Jolt | NeDO |
| --- | --- | --- | --- |
| Slip, hanger | 27.5 / 12.4 cm | 18.0 / 7.9 cm | 19.1 / 11.1 cm |
| Slip, dress form | 7.4 / 3.8 cm | 7.9 / 5.1 cm | 7.9 / 5.1 cm |
| Chiffon maxi, hanger | 44.6 / 28.7 cm | 20.9 / 9.5 cm | 23.7 / 13.5 cm |

### What it looks like now

In `test-report/veil-gate/shots/`, `clips/` and `tops/` (same names as before), Veil on the left.

- **Slip on the hanger:** clean at rest, front and back apart. It reads more like satin than either
  other engine.
- **Shirt on the hanger:** placket and buttons in front. From the side the back is clean (it showed
  the placket through it with `146102d`; `tops/shirt-hanger-back-veil-after.png` against
  `before-m4/tops/`). In the breeze a sleeve tangles into the front.
- **Hoodie on the hanger:** the sleeves hang outside the body now, but a cuff sticks out at the hem.
  From the side, the hood hangs off the back as a long strip down to the hem.
- **Pulling (soft grab, 5 cm):** no more tent. The patch follows the hand and the cloth folds
  broadly around it, on the slip, the chiffon, the jeans' leg and the slip on the form. This is the
  best pull of the three.
- **Chiffon maxi:** sheer, soft vertical folds at rest. In gusts it still swings out far.
- **Slip on the dress form:** fine at rest; in the breeze a dark gap opens near the hem where front
  and back part.
- **Jeans:** on par with both.

### What Veil needs now

1. **Layers that stay apart through a quick pull,** or that come apart again once crossed: today a
   fast pull leaves hundreds of crossed edges for good. More substeps or continuous contact while a
   grab moves fast, or an untangling pass, would fix what a visitor sees first.
2. **The hoodie on the hanger:** a stretched edge of 2.4–8.6 and the hood hanging as a strip.
   Self-collision pushes apart layers that are closer at rest than the thickness (the flat sleeves,
   2.4 mm against 4 mm); `146102d` without self-collision is clean. Ignoring pairs that start
   within the thickness would fix it; `?engine=veil&garment=hoodie&display=hanger` shows it.
3. **The chiffon shirt crosses at rest** (1 mm chiffon in a close fit): thicker contact for thin
   fabrics, or a minimum contact distance per world.
4. **Cost:** the hoodie drops to 106 fps alone and 83 next to Jolt. Self-collision's broad phase on
   the double-layered hood is the likely cost.

## How to look at it

- `?engine=veil` runs Veil; it is in the engine picker as the third engine, after NeDO and Jolt,
  so it is never the default.
- `?engine=veil&compare&vs=jolt` (or `vs=nedo`) puts Veil on the left and the named engine on the
  right. Without `vs`, Veil is compared with NeDO, and NeDO and Jolt with each other as before. `vs`
  is read once at load (the URL is rewritten as the state changes).
- `&debug&dumpVeil` keeps every argument handed to Veil (cloth spec, colliders, world options, the
  last wind) on `window.veilDump`; `VEIL_EVIDENCE=dump` writes it with the worst edge over time and
  the crossings by garment part (`VEIL_DUMP_DIR`, `VEIL_DUMP_ONLY=hoodie`, `VEIL_KNOBS`).
- Gate knobs, to try by eye: `&veilBending=mesh` keeps the whole garment's sewn curvature as the
  bending rest shape (default: only the structured parts), `&veilBendScale=10` makes every fabric
  that much stiffer to bend, `&veilBendIterations=2` runs bending twice per substep, and
  `&veilStructure=off` treats collars, cuffs and hoods as plain cloth (as before `146102d`),
  `&veilThickness=4` sets every fabric's thickness in mm, and `&veilSelf=off` turns self-collision
  off.
- The evidence is reproducible: `VEIL_EVIDENCE=fps|sway|shots|clips|tops|backs|probe npx playwright test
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
  jersey, fleece). Grabbing goes to `world.grab` with a 5 cm patch (`f8378c3`).
- **Self-collision** (`f8378c3`): on for every cloth, keeping layers the fabric's *contact
  thickness* apart: Veil's `material.thickness` is a contact distance, not a visual one, so it gets
  `contactThickness` from `src/fabrics.ts` (the fabric's thickness, never under 3 mm; fleece 4 mm),
  the same distance main sizes flat layers' gaps by. `EngineInfo.capabilities.selfCollision` is true.
- **Colliders:** `{ type }` becomes `{ kind }`; a plane's `offset` becomes `point = normal ·
  offset`; collider friction 0.5. The dress form has 19 colliders, 23 with arms, the legs form 32:
  over Veil's first limit of 16, which the Veil session raised to 64 the same day. The adapter
  throws a clear error if a world ever goes over.
- **Fabrics:** the Veil session's starting points (SI units; bending in N·m), filled in for the
  fabrics it didn't cover, with NeDO's densities so all three engines hang the same mass:

  | Fabric | Density kg/m² | Warp/weft compliance m/N | Shear | Bending N·m | Damping | Friction | Contact thickness mm | Attachments |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | satin, trim | 0.09 | 1/3000 | 1/30 | 1e-6 | 0.3 | 0.25 | 3 | tight |
  | chiffon (drag 1.2) | 0.05 | 1/1000 | 1/5 | 1e-7 | 0.2 | 0.35 | 3 | tight |
  | modal | 0.13 | 1/400 | 1/10 | 2e-6 | 0.4 | 0.45 | 3 | 10% |
  | cotton | 0.14 | 1/2000 | 1/20 | 1e-5 | 0.4 | 0.5 | 3 | tight |
  | lace (drag 0.6) | 0.07 | 1/1500 | 1/15 | 5e-6 | 0.3 | 0.45 | 3 | tight |
  | velvet | 0.14 | 1/2000 | 1/20 | 8e-6 | 0.6 | 0.7 | 3 | tight |
  | jersey | 0.14 | 1/300 | 1/10 | 3e-6 | 0.5 | 0.5 | 3 | 10% |
  | fleece | 0.2 | 1/500 | 1/10 | 2e-5 | 0.8 | 0.7 | 4 | 10% |
  | denim | 0.2 | 1/5000 | 1/50 | 5e-5 | 1.0 | 0.6 | 3 | tight |

  The session's densities were heavier (chiffon 0.03, jersey 0.18, fleece 0.28, denim 0.4). At 0.03
  the chiffon maxi flew out level in the breeze. Bending is 10–100 times softer than NeDO's `edgeKe`
  for the same fabric (satin 1e-6 against 1e-4). Veil's is calibrated to plate energy, close to
  measured fabric rigidity, and Veil can't reach more than about 3e-5 on our meshes anyway.
- **Wind:** a new optional `ClothEngine.setAirVelocity({ velocity, gustiness })`. The stage's one
  `Breeze` now also gives its breeze as moving air: the same heading (and its slow wander), at a
  mean `BREEZE_AIR_SPEED` of 0.85 m/s (0.7 before the insides were sheltered), with gustiness 0.75 (the push's own gust depth). Engines that
  have the method get it instead of `setWind`; NeDO and Jolt keep the uniform push. As the Veil
  session advised, Veil makes the gusts itself, so they travel downwind across the cloth, which is
  what makes it flap. Driving the speed from our gust envelope instead would lose that.

## First run (Veil 72c0a2d, no self-collision)

### Frame rate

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

### The breeze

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

### What it looks like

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

### Structured parts (Veil 146102d)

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

### Tests on this branch

- `e2e/veil.e2e.ts` (6 tests, strict about console errors): Veil in the picker and from a link;
  `?vs=jolt` and `?vs=nedo` comparisons; default partners; the jeans on the legs form (more than 16
  colliders); the breeze reaching Veil as moving air.
- `e2e/physics.e2e.ts` runs every shared check on Veil too: 40 of 45 pass, with the same limits as
  NeDO and Jolt. Penetration is 0.0 mm everywhere; mean stretch is 1.002–1.011; the worst edge is
  1.44 (shirt on a try-on form); the cloth comes to rest (bounce 0.02 cm). The five tops-on-the-hanger
  self-crossing checks fail for lack of self-collision.
- All other specs pass in both projects (61 tests), Veil's addition changing nothing for NeDO and Jolt.
- With `f8378c3`, in the full run: 50 of the 51 Veil tests passed. The one failure was the cotton
  shirt passing a check marked as expected to fail; it and the cotton tee are now `fixme` (see the
  rerun). An earlier
  run, before the breeze went up to 0.85 m/s, also had the form's sway at 5.4 cm (floor 6 cm), and
  once the hung slip didn't come to rest (16 cm/s; 1.4–3.7 cm/s in three later runs). The other 55
  specs pass in both projects.

### What Veil needs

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

### First verdict (72c0a2d)

**Not clearly better yet.** Veil's motion is the best of the three: a pulled slip folds like
silk, and its breeze is real moving air with travelling gusts, at 120 fps where NeDO runs at 80–110.
On the dress form and for the jeans it is on par. But on the hanger, where a shop shows most garments,
its panels and sleeves visibly pass through each other at rest. A seller would see that before the
motion. Per-vertex bending (`146102d`) gives the hood some body, but the collar is still soft. Once
self-collision is in, the gate is worth running again: this branch reproduces all the evidence in
about 15 minutes.
