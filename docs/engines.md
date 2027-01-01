# Cloth engines

How each engine works in plain words, how it is tuned for each fabric, what it cannot do, and what
we measured. The app talks to every engine through `ClothEngine` (`src/engines/types.ts`); see
[architecture.md](architecture.md) for the interface.

All numbers below were measured in Chrome on an Apple Silicon Mac (120 Hz display) with
`?debug` and the browser tests (`e2e/physics.e2e.ts` reads the cloth through `window.cloth`).

## What every engine gets

- **The same garment mesh**: for the nightgown a welded tube of ~2,000 vertices
  (`src/garments/slip.ts`), with two straps. Each strap is pinned along its top: the apex row and the
  row on each side, so the strap rests on the hanger bar or the shoulder over a few centimetres
  instead of hanging the whole slip from one row. For the tee, a welded body with two sleeves
  (`src/garments/top.ts`, ~1,650 vertices), pinned along its shoulder seams over the form's shoulders.
- **The same colliders**: the floor and, on the dress form, its capsules (and its arms, for tops).
- **A fabric id** (`satin`, `trim`, `chiffon`, `modal`, `cotton`, `lace`, `velvet`, `jersey`; the tee is offered in jersey and cotton). Lace trim (`trim`)
  moves exactly like satin in every engine; only its look differs. Prints never reach the engines:
  they only change the shader. Material parameters don't translate between
  solvers, so each engine keeps its own table per fabric.
- **Flat layers built apart.** Each fabric has a thickness (`src/fabrics.ts`, chiffon 1 mm to fleece
  4 mm), and solvers that keep cloth off itself get a *contact thickness*: the fabric's, but never
  under 3 mm (`contactThickness`; a contact distance, not what the eye sees). A top cut flat for the
  hanger keeps its front and back layers twice the garment's largest contact thickness apart
  (`flatLayerGap`: hoodie 8 mm, tee and shirt 6 mm): its folds end round, and its sleeves' rings are
  spaced along the flattened outline, so no edge at a fold is shorter than the contact thickness.
  Its sleeves, hood and collar also start that gap clear of the body and the panels (`clearOf`: the
  underarm, the hood on the back, the collar on the shoulders), since a solver exempts a cloth's own
  pairs that start within its contact thickness, sleeve against body included. Nor does the cut
  cross itself: each sleeve ring moves out as a whole until it clears the body's side
  (`keepSleevesOutside`; the larger sizes' bodies widen faster than their shoulders), and a part
  that starts inside the panels is cleared out through them, not further in. A unit test checks
  every hanger top in every size for edges through far triangles (more than two edges away); there
  are none. The shirt's collar used to have up to 12: the flat cut's shoulder is a sharp ridge,
  higher and flatter than the form's shoulder the fall is shaped on, so the fall over each seam
  dipped under it. It now rises over the seam, a layer gap (and the margin) above it.
  Jolt's own self-collision thickness (one edge, below) is a separate, much larger setting.

## Veil (WebGPU, the default)

Veil ([github.com/ewajs/veil](https://github.com/ewajs/veil), MIT) is our own cloth solver, written
for this demo and kept public. It became the default engine on WebGPU on Dec 14, 2026, after the
side-by-side gate in [veil-gate.md](veil-gate.md): at rest it drapes like NeDO, dragged it makes
real folds where Jolt barely moves, in moving air it sways and settles, and it holds layers apart,
at Jolt's frame rate. It is MIT, so the possible commercial build can use it.

### How it works

- **XPBD.** The cloth is particles (the mesh's vertices) held by constraints: stretch along the
  warp and the weft, shear, and bending across each pair of triangles. Every frame is split into
  short substeps; each substep moves the particles under gravity and wind, then nudges them until
  the constraints hold, each by an amount set by its *compliance* (the inverse of its stiffness).
  Everything runs in WebGPU compute shaders on three's own GPU device: one submit per frame.
- **Thread directions** come from the mesh's uvs (`cornerUvs` in `src/engines/veil/convert.ts`,
  with the back seam's corners moved up by one turn), so warp and weft can differ.
- **Pins and attachments.** The garments' pins (strap tops, the tops' shoulder seams, the skirt's band, the jeans'
  waistband) are fixed; long-range attachments keep each vertex within its rest distance of the
  pins: tight for wovens, 10% slack for knits.
- **Contacts.** Colliders (the floor, the form's capsules) and the cloth itself: point against
  triangle, keeping layers the fabric's *contact thickness* apart (`contactThickness`: the fabric's
  thickness, never under 3 mm). An untangling pass pushes an edge that pierces a nearby triangle
  back out, except right at seams (an edge end within two edges of the triangle's corners), where
  parts are sewn together.
- **Spinning colliders.** A capsule's ends don't show a turn about its own axis, and under a turning
  form the neck, the legs, the arms and the stand's pole turn just so. Each posed capsule carries a point
  on its surface (`mark`), from which `twistBetween` reads the turn of each frame; the adapter adds it up
  per collider and passes it as Veil's `spin`, so friction takes sleeves and trouser legs along.
- **Finer chiffon.** The bending floor (`bendComplianceFloor`, below) makes a coarse mesh stiffer than its
  fabric, chiffon most of all (55-98×). So Veil asks for chiffon nightgowns and skirts on a mesh 1.35 times finer
  along each side (`capabilities.meshDetail`), which cuts the extra stiffness by 1.35³, about 2.5
  times. The other engines, and the chiffon shirt, keep the usual mesh.
- **Structured parts** (collars, cuffs, hoods, the jeans' waistband) bend stiffer by the garment's
  own factors and keep their sewn curvature as their rest shape; the rest of the garment rests flat.
- **A bending floor.** No fabric bends softer than the mesh can show: bending stiffness is at
  least ρ g h³ (`bendComplianceFloor`, with h the mesh's median edge). Softer than that, a fold is
  shorter than an edge, and a pull crumples the cloth into a lump that crosses itself.
- **Wind as moving air.** Veil gets the stage's breeze through `setAirVelocity` (a mean velocity
  and how much it gusts) instead of a uniform push: each triangle feels the air by how it faces it
  (`drag` and `lift`), the inside of a garment a fifth of it (`innerWind`), and Veil makes the gusts
  itself so they travel downwind across the cloth.
- **A soft grab.** Pulling holds a 5 cm patch around the grabbed vertex, firm at the center and
  soft at the edge, instead of one vertex that tents.
- **GPU timing.** Where the device has timestamp queries, `?debug` shows the solver's GPU time per
  frame (`step (GPU)`).

### Fabric tuning (`src/engines/veil/VeilEngine.ts`)

SI units: compliance in m/N, bending as stiffness in N·m (`bendCompliance` is its inverse). Densities
are NeDO's, so all three engines hang the same mass. Veil's defaults: drag 1, lift 0.5.

| Fabric | Density kg/m² | Warp/weft compliance | Shear | Bending N·m | On the slip, with the floor | Damping | Friction | Drag / lift | Attachments |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| satin, trim | 0.09 | 1/3000 | 1/30 | 1e-6 | ×14 | 0.3 | 0.25 | default | tight |
| chiffon | 0.05 | 1/1000 | 1/5 | 1e-7 | ×77 | 0.2 | 0.35 | 0.5 / 0.25 | tight |
| modal | 0.13 | 1/400 | 1/10 | 2e-6 | ×10 | 0.4 | 0.45 | default | 10% |
| cotton | 0.14 | 1/2000 | 1/20 | 1e-5 | ×2.2 | 0.4 | 0.5 | default | tight |
| lace | 0.07 | 1/1500 | 1/15 | 5e-6 | ×2.2 | 0.3 | 0.45 | 0.6 / 0.3 | tight |
| velvet | 0.14 | 1/2000 | 1/20 | 8e-6 | ×2.7 | 0.6 | 0.7 | default | tight |
| jersey | 0.14 | 1/300 | 1/10 | 3e-6 | ×7 | 0.5 | 0.5 | default | 10% |
| fleece | 0.2 | 1/500 | 1/10 | 2e-5 | ×1.5 | 0.8 | 0.7 | default | 10% |
| denim | 0.2 | 1/5000 | 1/50 | 5e-5 | ×1 | 1.0 | 0.6 | default | tight |

"On the slip, with the floor" is how much stiffer the floor makes each fabric on the slip's mesh
(median edge 2.5 cm); a finer mesh lowers the floor. How hard the wind pushes against the weight
goes with drag over density: satin is 1 / 0.09 ≈ 11. Chiffon at drag 1.2 was 24, so the wind was as
strong as its weight and the maxi stood out like a sail; at 0.5 it is 10. Lace, an open net, is
0.6 / 0.07 ≈ 8.6; its lift is half its drag, like the defaults.

### Gaps

- **The satin shirt in the breeze** briefly crosses itself: up to 38-103 edges, none at the end of
  14 s. On Veil `1629991` (the code of `96c250e`) it runs at 120 fps with a lowest second of 107-120;
  on `b7d7254` it fell to 26 for moments (docs/verification.md, "Veil 96c250e").
- **On a turning form the dress lags the straps**: a chiffon maxi's neckline by up to 48 degrees in the
  strongest breeze, a satin slip's by about 40 with none. Until Veil `61d6d4e` it lagged far more and
  the chiffon rode up around the neck: a capsule turning about the vertical looked still to Veil where
  its axis stood still, so friction there held the dress back (docs/verification.md, "Veil 61d6d4e").
- **Held satin pokes through itself** at the hand in about a third of hard pulls: since Veil `92fe7dd` cloth
  pinched onto itself stops untangling, so it lies still instead of shaking. It clears once let go
  (docs/verification.md, "Veil 8da6d80").
- **An XL cotton tee on the hanger** can tangle for a few seconds in the breeze after a drag, since Veil
  `8da6d80` or the two versions before it (docs/verification.md, "Veil 8da6d80").
- **Pulled hard and held**, the slip bunches up and the solver takes 13–21 ms per frame (about 50
  fps; 36–42 ms and 24 fps before `b7d7254`). It recovers once let go.
- **Heaps on the floor**: unpinned cloth crumpled on itself still doesn't come to rest in Veil's own
  demo (Veil's docs/verification.md). Our garments are pinned, so none falls in a heap.
- **Denim** reads a little limp: one bending pass per substep can't make fine meshes stiffer than
  about 3e-5 N·m.
- **Presets were tuned by eye** on one machine (M1 Pro). Veil has not been tried in Cloth on a phone
  yet, nor have the atomic adds its shaders use since `b7d7254`.
- Like NeDO it needs WebGPU; without it the demo starts on Jolt.

### Measured

At pixel ratio 2 on the M1 Pro, Veil alone runs at 110–120 fps with 1.8–6.4 ms of GPU time per frame
on the maxi, the slip, the shirts and the jeans; with older pins the hoodie (about 100 fps) and the satin shirt in the breeze fell below it (see docs/verification.md, "Veil 96c250e"). It passes every
physics check in `e2e/physics.e2e.ts` (no sinking into colliders, mean stretch under 3%, settling after
a drag and in the breeze).

**Coming to rest** (Dec 30, 2026). A self-contact used to push its vertex and nothing pushed the other
layer back, so contacts fed motion in: the satin and chiffon maxi swung at the hem forever. Since
Veil `b7d7254` each contact pushes both ways. Mean vertex speed (one run each, M1 Pro):

| Setup | Before (`82bc014`) | After (`b7d7254`) |
| --- | --- | --- |
| Satin maxi on the form, 14 s / 30 s | 40 / 29 mm/s | 7 / 6 mm/s |
| Chiffon maxi on the form, 14 s / 30 s | 48 / 37 mm/s | 7 / 5 mm/s |
| Slip on the hanger, 14 s | 13 mm/s | 7 mm/s |
| Slip on the form, 14 s | 6 mm/s | 4 mm/s |
| Jeans, 14 s | 3 mm/s | 3 mm/s |
| Slip, 6 s after a hard pull | 32 mm/s | 15 mm/s |

After three quick pulls each on the hoodie and the cotton, chiffon and satin shirts on the hanger, at
most 2 new crossings were left 6 s later.

## NeDO (WebGPU)

**What it is.** A learned cloth solver from NVIDIA and Dalian University of Technology, run on the
GPU by `nedo-web-sim`. Each substep is an implicit Euler step: a graph neural network looks at the
mesh and proposes how every vertex should move, an optimizer refines that over a few iterations,
and a contact stage (DAT) keeps the cloth out of colliders and out of itself. It is the only engine
here with **self-collision**, so the front and back of the slip never pass through each other.

**Licensing.** Code Apache-2.0; the pretrained weights are for non-commercial research only (see
the README). The panel says so next to the engine switch.

**Tuning (`src/engines/nedo/NedoEngine.ts`).**

| Fabric | density kg/m² | triKe / triKa N/m | edgeKe N·m | friction |
| --- | --- | --- | --- | --- |
| satin | 0.09 | 50 / 100 | 1e-4 (silk) | 0.35 |
| chiffon | 0.05 | 45 / 90 | 5e-5 | 0.3 |
| modal | 0.13 | 35 / 70 | 1.5e-4 | 0.45 |
| cotton | 0.14 | 50 / 100 | 3e-4 (cotton) | 0.6 |
| lace | 0.07 | 45 / 90 | 2e-4 | 0.35 |
| velvet | 0.14 | 50 / 100 | 2.5e-4 | 0.7 |
| jersey | 0.14 | 40 / 80 | 8e-5 | 0.5 |
| fleece | 0.2 | 50 / 100 | 1.2e-4 | 0.7 |
| denim | 0.2 | 50 / 100 | 1e-3 | 0.75 |

Velvet is as heavy as cotton, not heavier: at 0.17 kg/m² the maxi's worst edge stretched 95% on
the hanger; at cotton's 0.14 it stretches 39–81% (satin: 35–57%), with the same mean as satin. It differs from cotton by bending a little more
easily, into rounder folds, and by gripping more (cloth friction 0.7 too).

Jersey (the tee's knit) is as heavy as cotton but stretches more easily in plane (40 / 80, the
softest after modal), bends far more easily (8e-5, between chiffon and satin) and grips a little
less. At cotton's 3e-4 the tee stood around the form as a stiff tube and its sleeves as cylinders;
softer, it settles onto the shoulders and the bust and its sleeves fold onto the arms.

The shirt uses the woven fabrics as they are: cotton (as poplin), satin and chiffon. Its collar
needs no help on NeDO: bending towards its cut shape keeps the points lying on the chest.

Denim (the jeans') starts from NeDO's `denim` preset: it bends ten times stiffer than silk and grips
(cloth friction 0.8). It is lighter than the preset's 0.4 kg/m² and stiffer in plane, like the
others, so the legs don't stretch hanging from the waistband: worst edge 1.03–1.04 in every size.
The legs hang as straight tubes with a slight flare at the hem.

Fleece (the hoodie's) is the heaviest fabric (0.2 kg/m²), a little stiffer to bend than jersey
because it is thicker, and it grips like velvet. At 2e-4 the hood stayed half upright behind the
neck; at 1.2e-4 it lies on the back.

- `triKe`/`triKa` are in-plane (membrane) stiffness; `edgeKe` is bending, which is what makes
  satin pool and cotton hold its folds. All fabrics add `strainDamping: 0.001` to settle flutter.
- **The inertial first guess** (`initialization: 'inertial'`, Dec 12). Each substep's solve starts
  from a guess. NeDO's default, `'adaptive'` (VBD's gravity-based guess), feeds energy back at our
  1/120 s step: the whole slip bounced up and down by ~12 cm, every ~0.65 s, forever (on iPhone and
  in Chrome alike), and the breeze was lost in it. Starting from the inertial prediction it comes
  to rest. Measured on the M1 Pro at pixel ratio 2, mean vertex speed and the range of the cloth's
  mean height over 3 s windows (`test-report/nedo-tune.mjs`), breeze sway as the centroid's
  largest move in 5 s:

  | Setting (hanger, satin) | fps | Bounce 15–18 s | Speed 15–18 s | Breeze sway |
  | --- | --- | --- | --- | --- |
  | adaptive (before) | 79 | 12.6 cm | 34 cm/s | lost in the bounce |
  | adaptive, precision fp32 | 65 | 11.6 cm | 39 cm/s | |
  | adaptive, without the WebKit patch | 67 | 12.0 cm | 40 cm/s | |
  | adaptive, 10 iterations | 36 | 2.2 cm | 13 cm/s | 15 cm |
  | adaptive, 1/180 s | 54 | 5.5 cm | 23 cm/s | 17 cm |
  | adaptive, 1/240 s × up to 4 | 42 | 0.3 cm | 2.2 cm/s | 13 cm |
  | gravity | 101 | 0.8 cm | 2.9 cm/s | 42 cm |
  | air drag 3 (adaptive) | 87 | 0.4 cm | 3.7 cm/s | 15 cm |
  | **inertial** | **106** | **0.0 cm** | **0.2 cm/s** | **11 cm** |

  With the inertial guess, at rest within 8 s and 0.0–0.2 cm/s by 15 s: form satin (96 fps),
  form chiffon (92), hanger maxi lace (82), hanger cotton (116), form maxi velvet (92). The breeze
  swayed the slip 11 cm on the hanger and 5 cm on the form (Jolt: 18 and 8), which `WIND_GAIN`
  then evened out (next item). The e2e `stops bouncing, then sways in the breeze` watches this over
  time for both engines.
- **The breeze at 1.8× (`WIND_GAIN`, Dec 13).** Both engines get the stage's one breeze, added to
  gravity, but NeDO's air drag damps velocity, so the cloth only follows part of each gust: on the
  iPhone the owner saw it sway much less than Jolt. Scaling the push NeDO gets evens them out.
  Slip, centroid's largest move / hem's largest move in 8 s of breeze (M1 Pro):

  | | Hanger, satin | Hanger, chiffon | Form, satin | Form, chiffon |
  | --- | --- | --- | --- | --- |
  | Jolt | 17.2 / 31.5 cm | 17.6 / 31.9 | 7.9 / 16.7 | 7.7 / 16.3 |
  | NeDO, gain 1 (before) | 11.0 / 19.4 | 9.1 / 16.2 | 4.8 / 9.6 | 4.4 / 9.0 |
  | NeDO, gain 1.7 | 18.2 / 32.3 | 14.1 / 25.1 | 7.7 / 15.2 | 6.8 / 13.4 |
  | **NeDO, gain 1.8** | **19.2 / 34.1** | **16.9 / 30.1** | **7.9 / 15.5** | **7.0 / 13.8** |
  | NeDO, gain 2.0 | 21.1 / 37.4 | 18.9 / 33.9 | 8.2 / 16.3 | 7.6 / 15.0 |

  With the breeze off again, NeDO is back within 1.2 cm of where it hung and still (under 0.4 cm
  of motion) 6 s later at every gain.
- **Air drag 1.0 for every fabric** (`dampingRate`, 1/s; the presets' 0.2 is overridden). It was
  chosen before the first guess was found to be the cause; with the inertial guess, 0.4 settles
  too (0.6 cm/s at 8–11 s) and sways only a little more (13 cm), so it stays at 1.0. At 0.2
  the cloth never came to rest at our 1/120 s substeps. Half a minute after it was hung, a slip
  kept swinging and twisting at a mean vertex speed of 3–8 cm/s, rising rather than dying away (the
  same before the breeze existed; the solver feeds a little energy back at this step size, and the
  drag could not take it out). Mean speed every 2 s over 27 s, measured with `window.cloth`:

  | Air drag | Hanger, satin | Form, satin | Hanger, cotton |
  | --- | --- | --- | --- |
  | 0.2 (preset) | 2.4–8.3 cm/s | 1.2–6.8 | 3.3–10 |
  | 0.6 (satin) | 1.8–7.1 | | |
  | **1.0** | **0.7–2.1** | **0.4–3.2** | **0.7–1.8** |

  Jolt settles to 0.2–0.5 cm/s. A breeze still swings the hem up to 42 cm at 1.0, and a pull still
  swings it freely.
- **Why membrane stiffness is at the top of the range.** With NeDO's silk preset (8 N/m) the straps
  stretched by 33% on average (70% on the long V) and the whole slip sank 18 to 33 cm. A strap
  ~2.6 cm wide carrying half the slip's weight at that stiffness stretches by about
  `weight / (stiffness × width)`, which is what we saw. Real fabric barely stretches in its plane,
  and static sag scales with density / stiffness, so we use 50 N/m (the top of the safe range) and
  lighter densities. Strap stretch is now 3 to 5%, the drop about 5 cm.
- **Timing.** NeDO's default is 1/300 s substeps, up to 6 per frame. Each costs about 6 ms of GPU
  time here, so a frame took ~37 ms (27 fps) and, because NeDO drops time it cannot simulate, the
  cloth ran at **half speed**. We use 1/120 s, at most 3 substeps, 5 solver iterations: 120 fps in
  real time, with the same drape and swing by eye. At 1/100 s the slip already sagged oddly.

| Setting | fps | real time |
| --- | --- | --- |
| 1/300 s × up to 6 (default) | 27 | 0.54× |
| 1/150 s × up to 3 | 59 | 1× |
| **1/120 s × up to 3** | **120** | **1×** |

- **Two cloths.** Comparing sizes puts a second cloth in the same world (see architecture.md).
  Two worlds side by side ran at 30 fps and, past 3 substeps a frame, in 75% slow motion; one world
  with both cloths runs at 55 to 75 fps in real time: a step's cost grows much less with a second
  cloth than with a second world.

**Gaps.** Its CPU copy of the positions (used for picking) lags a few frames. The model was trained
on garments worn on bodies, so very soft settings sag on a hanger; keep membrane stiffness high.

### Safari and iPhone (`webkitShaderPatch.ts`)

On iPhone NeDO didn't start and the demo fell back to Jolt, while
[vercel-nedo](https://github.com/rauchg/vercel-nedo) runs NeDO on the same phone. The cause is a
bug in WebKit's WGSL-to-Metal compiler, which every iOS browser and Safari 26 on the Mac share
(#49). Any shader module that uses `atomicCompareExchangeWeak` gets WebKit's Metal helper
`__wgslAtomicCompareExchangeWeak(T atomic1, S compare, V value)`, which returns
`__atomic_compare_exchange_result<decltype(compare)>`. `compare` there is the helper's own
parameter, and its declared type carries Metal's `thread` address space, which a struct field may
not have, so Metal rejects the module and `createWorld` fails. That is in WebKit's
`Source/WebGPU/WGSL/Metal/MetalFunctionWriter.cpp` on the Safari 26 release branches
(`safari-7622`, `7623`, `7624`); WebKit main now uses `S`, which a later Safari will ship. Because
the bug is inside the helper, nothing at the call site avoids it: a module must not use
compare-and-swap at all.

NeDO uses compare-and-swap only for one thing, adding a float into a buffer of `atomic<u32>`
(gradients, GNN pooling and statistics, DAT surface corrections, render normals). The patch
rewrites each of those loops into a float add built from `atomicExchange`, which WebKit lowers to
Metal's own `atomic_exchange_explicit`: take the running sum out (leaving 0), put it back plus our
value, and if what we took back out of the slot on that second exchange isn't zero, another lane
added in between, so add theirs on the next turn. Every value is added exactly once, the buffers
still hold plain `f32` bits, and no reader changes. The only difference from compare-and-swap is
that a slot reads low while a lane is between its two exchanges, which matters only to a reader in
the same dispatch; NeDO reads these sums in later passes.

vercel-nedo rewrites the same loops in fixed point instead. That changes what the buffers hold, so
every reader must change too, and a fixed scale costs small gradients (near 1e-3) most of their
precision.

The patch runs in every browser (it wraps `createShaderModule` on the shared device before
`createWorld`), so Chrome's e2e runs the very shaders an iPhone compiles. A unit test reads the
pinned nedo-web-sim bundle and checks that no compare-and-swap is left in any shader, the DAT
surface contact's `surfCorrU32` and the rigid-body ones included, that every rewrite targets an
`array<atomic<u32>>`, and, in a JS model of the loop, that interleaved lanes always leave the full
sum. A version bump with a loop of another shape fails that test.

**Not confirmed on an Apple device yet**: Playwright's WebKit has no WebGPU. To check on the
phone, open `?debug`: if NeDO still fails, the diagnostics overlay shows why (`NeDO failed: …`).

## Jolt (WASM)

**What it is.** [Jolt Physics](https://github.com/jrouwe/JoltPhysics.js) soft bodies, compiled to
WebAssembly, on the CPU main thread. It is an XPBD solver: every substep it predicts where each
vertex goes under gravity, then repeatedly nudges vertices to satisfy constraints (keep edge lengths,
resist shear, resist bending, stay out of colliders). A constraint's *compliance* is its inverse
stiffness: 0 is rigid, larger is softer. Jolt's soft bodies don't collide with themselves; **our own
self-collision pass** runs between its steps (below).

**Licensing.** MIT; fine for a commercial build.

**Tuning (`src/engines/jolt/JoltEngine.ts`).**

| Fabric | bend compliance | linear damping | friction |
| --- | --- | --- | --- |
| satin | 2.5 | 0.1 | 0.2 |
| chiffon | 2 | 0.25 | 0.3 |
| modal | 3 | 0.15 | 0.45 |
| cotton | 1.5 | 0.2 | 0.6 |
| lace | 1.2 | 0.2 | 0.4 |
| velvet | 1.8 | 0.3 | 0.7 |
| jersey | 8 | 0.2 | 0.5 |
| fleece | 0.8 | 0.3 | 0.7 |
| denim | 1 | 0.3 | 0.75 |

Cotton used to bend at 0.01 to hold its folds, but any compliance below 1 kept a flared style in
its cut shape: on the dress form the babydoll stood out as a stiff bell (still at 0.3 and 0.5) and
the slip as a smooth cone. At 1 both fell like cloth on the hanger, but on the dress form satin, cotton
and lace (then 0.7) still stood out as smooth A-lines, while chiffon (2) and modal (3) fell close to
the form. Satin, the most fluid of them, now bends at 2.5; cotton (1.5) and lace (1.2) stay a
little crisper and keep a slight flare. Cotton also differs by gripping (friction) and settling
sooner (damping). Velvet (1.8) sits between satin and cotton, damps the most
(it is heavy and settles quickly) and grips the most. Jersey (8) bends the most easily of all: at 2
the tee's sleeves stood out as rigid cylinders; at 8 they fold onto the arms and the body falls close.
Fleece (0.8) bends the least of all here, unlike in NeDO, because the hood has to keep its shape:
at 2.5 it lay on the back as a wide collar bunched in the middle, at 4 and 6 it crumpled into two
lobes; at 0.8 it lies as one rounded hood with its seam down the middle, as in NeDO.

Denim (1) bends like cotton. At 0.4 the jeans' legs hung as straight tubes and their hems stood
on the base without breaking: the extra length cut into the bottom of each leg (see
architecture.md, "The jeans") only stacked on NeDO. At 1 both engines break into soft folds above the
hem. The waistband is 6× stiffer still (`ClothSpec.stiffness`) and pinned. Self-collision keeps the inner
thighs apart: no edge crossed the cloth after settling in any size or a try-on body, worst edge
1.13–1.24.

**The hood is stiffer than the fabric** (`ClothSpec.stiffness`, Dec 13): each bend constraint's
compliance is divided by the mean stiffness of its four vertices, and where that is over 1 the
constraint keeps its sewn angle instead of relaxing flat. The hood is built as the pouch it lies in
(docs/architecture.md) and is 30× the fabric's stiffness from its third row on, so it keeps that shape. On the hanger that
stiffness also holds it off the back panel: at 8 it swung through the panel (200 crossing edges
against 50 in node, whatever its size). (The
hood before it, built standing and left to fall, crumpled in jersey at 3 and 4.) The shirt's collar is 8× the fabric, and keeps its roll and points in cotton, satin and chiffon.

Shared by every fabric:

- **Substeps:** 1/180 s, up to 6 per frame, 4 iterations each. At 1/60 s with 10 iterations the slip
  buckled into lumps; smaller steps with fewer iterations drape smoothly for about the same cost.
- **Stretch compliance 1e-6.** Rigid (0) fights itself within the iterations: worst edge 1.36× its
  rest length; 1e-6 gives 1.03×.
- **Shear compliance 1e-3.** Woven fabric shears easily on the bias. With rigid shear the triangle
  mesh *locks* (it cannot fold without stretching), and a flared slip hung as a stiff cone. 1e-3 lets
  it fall into folds; 1e-2 already sags (worst edge 1.7×).
- **Only diagonals shear.** Jolt guesses from the rest shape which edges are a quad's diagonals and
  gives only those the shear compliance. On the tops' skewed cells (around the armholes, along a
  gathered rib band) it guessed wrong: about 500 of the hoodie's 7000 edges were rows or columns
  made soft, and its rib rows stretched to 2.3× in the breeze. Meshes built from quads (the tops,
  the jeans) now pass their diagonals (`ClothSpec.shearEdges`), and every other edge gets the
  stretch compliance back after `CreateConstraints` (`holdThreads`). The nightgown doesn't pass
  them: Jolt's guess there is part of how its drape was tuned. Tried first: stiffer shear
  everywhere calmed the shirt and the tee but not the hoodie (1e-4: up to 2.11×), and would stiffen
  every drape; more iterations (6, 8), smaller steps (1/240 s), distance bends, geodesic or no
  long-range attachments, and no self-collision didn't help.
- **Bend rest angle 0.** Jolt takes each bend's rest angle from the starting shape, so the slip
  "remembered" being a flared tube and held it like a lampshade. We zero them after
  `CreateConstraints`, so it bends towards flat, as NeDO does.
- **Fold seed.** A perfectly round tube has nothing to make it buckle. A 6 mm ripple (9 waves around
  the garment) in the *starting* positions, not the rest shape, lets gravity turn the flare into
  folds. Reset restores the same seeded start.
- **Long-range attachments** to the pinned vertices stop the slip from slowly stretching under its
  own weight. Dragging past their reach makes the slip swing towards the pointer instead. They
  measure straight-line distance. Geodesic ones (along the cloth) were tried for the hoodie, whose
  hood starts arched over the neck, but they are looser (Jolt measures them through the mesh's
  edges, a zigzag): the worst edge on the dress form stretched to 1.45–1.66 instead of 1.11–1.16,
  and the hood fell about as far with straight-line ones (its mean height differs by 2 cm).

### Self-collision (`selfCollision.ts`)

Without it, a slip on the hanger (no body inside) fell flat, and its front and back folds passed
through each other: the back showed through the front in vertical strips, and the back's neckline
covered the front's V. After each rendered frame, a pass keeps vertices of the same cloth at least a
*thickness* apart:

1. Sort the vertices into a dense grid of thickness-sized cells over the cloth's bounding box
   (counting sort; neighbors are index offsets, and each pair is visited once from the own cell and
   the 13 cells after it).
2. For each pair closer than the thickness that was more than 1.8 edges apart in the rest shape
   (closer pairs are neighbors on the cloth), push both apart along the line between them, in inverse
   proportion to their mass; pinned and grabbed vertices don't move.
3. Remove the relative velocity that brings them together, and 20 % of the sliding part.

Each contact closes at most a tenth of the thickness per pass (`maxPush`), so a gap closes over a
few frames instead of all at once.

**Why a thickness of one edge** (2.7–3.4 cm on these garments): vertex against vertex leaves a gap,
since two edges can cross like an X while their four ends stay about 0.7 edge apart. Crossing edges
(an edge through a triangle it doesn't touch) on the satin slip on the hanger after 2 s: 314 without
the pass, 307 at 0.6 edge, 173 at 0.8, 0 at 1.0. One pass per frame was enough (after every substep
or twice per frame removed no more). The cost of the bigger thickness is softer, rounder folds:
layers rest an edge apart.

Measured in node (crossings at worst during the scenario / at the end; CPU per frame at 60 Hz):

| Scenario | Off | On | CPU added |
| --- | --- | --- | --- |
| Slip on the hanger, at rest | 314 / 313 | 0 / 0 | +0.5 ms |
| Maxi in chiffon on the hanger, breeze | 718 / 323 | 67 / 0 | +0.5 ms |
| Babydoll on the hanger, breeze | 556 / 210 | 0 / 0 | +0.25 ms |
| Maxi on the form, dragged across | 97 / 0 | 2 / 0 | +0.35 ms |
| Maxi on the form, breeze | 160 / 0 | 0 / 0 | +0.3 ms |

In Chrome (Linux desktop, `?debug` step time) the pass adds 0.4–0.7 ms per frame; the cloth comes to
rest as before or sooner (hanger slip 2.9 cm/s after 7 s instead of 5.7). On the dress form nothing
visible changes: the form keeps the layers apart already. **Not fixed:** the chemise's side slits
start out with their flaps crossing in the rest shape (3–8 crossing edges), and a vertex pass can't
untangle cloth that is already through itself.

**Why the push is capped** (Dec 13, with the hoodie). Layers pressed between the cloth and the
form, like the hood lying on the back or the front of the armhole, are less than a thickness apart
and can't move apart: the form is behind them. Pushed fully apart every frame, they shoved the
garment into the form and the solver pulled it back, so edges near the neck and the armholes
flickered to nearly 3 times their length. Measured in node on the dress form after 4 s (worst edge
over the last second / deepest point inside the form):

| Push per pass | Hoodie, fleece | Hoodie, jersey | Crossings, six slips on the hanger |
| --- | --- | --- | --- |
| whole gap | 2.76 / 6.8 mm | 3.25 / 4.3 mm | 1124 |
| 0.3 | 2.13 / 1.0 mm | 2.73 / 4.7 mm | |
| 0.2 | 1.78 / 0 mm | 1.99 / 4.2 mm | 1239 |
| 0.1 | **1.85 / 0 mm** | **1.46 / 0.7 mm** | 1791 |
| 0.05 | | | 4734 |

Crossings are summed over 36 samples in 6 s for each of the six styles at rest on the hanger
(without a body inside, the slips fall flat); the slip itself stays at 0 at every setting. A tenth
costs the hanger some brief crossings in the flat-falling styles and buys the tops their fit. Visually
the hood is the same either way. Running the pass before the substeps instead removed the
penetration but left the edges flickering (2.6).
The nightgown on the form and the tee don't change (worst edges 1.11–1.16 and 1.24).

**Gaps.** Self-collision is vertex against vertex, so a very fast drag can still push one layer
through another, and folds can't be sharper than about an edge. Runs on the main thread: one cloth costs ~2.6 ms of CPU per frame here at 120 Hz (about twice that per frame at
60 Hz, which runs twice the substeps); move it to a worker if a heavier garment or a
slow phone needs it.

## Measured settling (5 s from rest)

From `npm run test:e2e` (`e2e/physics.e2e.ts`), every engine × display × style. "Penetration" is
the deepest point inside the floor or the dress form; "stretch" is edge length over rest length.

| Engine | Penetration | Mean stretch | Worst edge |
| --- | --- | --- | --- |
| NeDO | 0 mm | 1.001 to 1.009 | 1.07 to 1.73 |
| Jolt | 0 mm | 0.99 to 1.00 | 1.10 to 1.20 |

Veil runs the same checks and passes them (see [its section](#veil-webgpu-the-default)).

The browser tests fail if any point sinks more than 1 cm into a collider or the mean stretch passes
3%. NeDO's worst edge is a single strap edge next to the pins, sampled mid-swing.

## A form that moves

What the cloth hangs on can move while it runs: `moveCollider(handle, spec)` for each collider and
`movePins(cloth, positions)` for each cloth's pinned vertices (one point per entry of
`ClothSpec.pinned`, in that order), both called every frame before `step`. Within that step the
colliders and pins travel from where they were to where they were sent, a little each substep, so
the cloth is pushed and carried instead of finding a collider inside it. Each engine says how fast
the form may turn on it (`capabilities.maxTurnSpeed`, rad/s; measured below); one that can't move
things says 0 and takes both calls as nothing.

- **Jolt.** A collider is a static body until it first moves, then a kinematic one: before a
  frame's substeps it gets the velocity that takes it to its new pose by the last of them
  (`MoveKinematic`), and it is stopped on the first frame it isn't moved. Jolt's soft-body contacts
  see a surface in motion, so friction drags the cloth along. Pinned vertices have no mass: each
  substep they are written a step closer to their target in Jolt's vertex array, the way a grabbed
  patch is. The long-range attachments measure from wherever the pins are, so they follow (unit
  tested: a slip carried 60 cm sideways in a second goes with its pins and keeps its lengths).
- **NeDO.** `collider.setTransform` and `body.setPinTargets`, with the world's
  `kinematicInterpolation` on, which blends both across a frame's substeps and sweeps contacts
  along the collider's path.
- **Veil.** `world.updateCollider` and `world.updatePins` (Veil `fdb2fb6`), which take the same
  things in the same order, so the adapter passes them straight through. Veil blends both across
  the step's substeps.

A capsule is given by its two ends, which don't say how it has turned about its own axis. Jolt and
NeDO need a rotation, so the adapters build it up frame by frame as the shortest turn from the
capsule's last direction to its new one (`src/engines/colliderPose.ts`). From the rest direction
instead, the shortest turn flips once the capsule points the other way, half a turn in one frame.
What is lost is spin about the capsule's own axis: a leg turning in place drags the cloth a little
less than it would.

### How fast each engine can turn (Dec 30, 2026)

The motion (`src/scene/formMotion.ts`): 270 degrees round and back, the speed following a sine, so
it peaks half way; plus a 2 degree lean. Each row is one and a quarter cycles of it and the stop, at
a peak speed set by hand (`window.cloth.motionSpeed`), on the satin skirt on the legs form (about
2,500 vertices, the whole waistband pinned), M1 Pro, Chrome, pixel ratio 1. "In the form" is the
deepest vertex inside a collider, against the form as it stood on the frame the cloth was read.
Crossings are edges through another part of the cloth; the skirt at rest has 0 on Veil and NeDO and 0 to
12 on Jolt (folds at the waistband). Run it again with
`MOTION_SWEEP=<engine> npx playwright test motion -g sweep`.

| Engine | Peak turn | In the form | Worst edge | Crossings, turning | Fps, turning | After 7 s at rest |
| --- | --- | --- | --- | --- | --- | --- |
| Veil | 1.65 rad/s | 0 mm | 1.13 | 0 | 116 | 0 crossings, 0.3 cm/s |
| Veil | 2.47 rad/s | 0 mm | 1.14 | 0 | 116 | 0 crossings, 0.3 cm/s |
| Veil | 3.3 rad/s | 0 mm | 1.20 | 0 | 118 | 0 crossings, 0.4 cm/s |
| Veil | 4.9 rad/s | 0 mm | 1.30 | 46 | 96 | 0 crossings, 0.5 cm/s |
| NeDO | 1.65 rad/s | 0 mm | 1.10 | 0 | 41 | 0 crossings, 0.1 cm/s |
| NeDO | 2.47 rad/s | 0 mm | 1.20 | 0 | 29 to 42 | 0 crossings, 0.1 cm/s |
| NeDO | 3.3 rad/s | 0 mm | 1.29 | 0 | 27 | 0 crossings, 0.5 cm/s |
| NeDO | 4.9 rad/s | 29 mm | 12× | 341 | 18 | torn: edges 6.8×, 180 crossings |
| Jolt | 1.65 rad/s | 0 mm | 1.24 | 10 | 118 | 0 crossings, 0.6 cm/s |
| Jolt | 2.47 rad/s | 0 mm | 1.29 | 16 | 118 | 0 crossings, 1.1 cm/s |
| Jolt | 3.3 rad/s | 2.5 mm | 1.43 | 43 | 115 | 0 crossings, 1.2 cm/s |

Jolt's own pass against self-crossing runs once per frame, so it does worse at 60 Hz than on this
120 Hz display. The same turn in node at 60 frames per second (the real solver, no GPU):

| Jolt at 60 fps | Peak turn | In the form | Worst edge | Crossings, turning | After 5 s at rest |
| --- | --- | --- | --- | --- | --- |
| skirt, satin | 1.23 rad/s | 0 mm | 1.33 | 24 | 0 crossings, 1.1 cm/s |
| skirt, satin | 1.65 rad/s | 1.1 mm | 1.31 | 117 | 96 crossings stay |
| skirt, satin | 2.47 rad/s | 3.3 mm | 1.59 | 113 | 0 crossings, 1.9 cm/s |
| skirt, satin | 3.3 rad/s | 5.0 mm | 1.94 | 758 | 17 crossings, 2.1 mm in the form |
| maxi, satin | 1.65 rad/s | 0 mm | 1.61 | 0 | 0 crossings, 5 cm/s (still swinging) |
| maxi, satin | 2.06 rad/s | 4.5 mm | 1.81 | 133 | 0 crossings |
| slip, satin | 1.65 rad/s | 0 mm | 1.72 | 0 | 0 crossings |
| slip, satin | 3.3 rad/s | 0.8 mm | 2.67 | 12 | 0 crossings |
| tee, jersey | 1.65 rad/s | 0.7 mm | 1.55 | none new | 0 mm |
| jeans, denim | 1.65 to 6.6 rad/s | 0 mm | 1.34 to 1.56 | 0 | 0 crossings |

What sets the speeds:

- **The turn peaks at 2.47 rad/s** (`TURN_SECONDS` 6): where the skirt lifts and flares on NeDO.
  At 1.65 it only swirls.
- **Veil: `maxTurnSpeed` 3.** Clean at 3.3 with no cost in frames (116 to 120 fps); at 4.9 the
  skirt folds onto itself while it turns (46 crossing edges, 2 as it stops) and comes apart again
  at rest. So Veil runs the full turn, and it is the engine to watch a skirt flare on.
- **NeDO: `maxTurnSpeed` 2.5.** Clean at 3.3, torn at 4.9 (and it doesn't recover), so the full
  turn runs with a third in hand. Turning costs it frames: 85 to 100 fps standing, 29 to 42 turning
  here. Under 40 fps its three substeps a frame no longer keep up, so the cloth runs in slow
  motion while the form keeps time, which makes the turn harder on it than its number says.
- **Jolt: `maxTurnSpeed` 1.25.** From 1.65 up its skirt's folds pass through each other at 60 Hz
  and some stay crossed; the maxi crosses from 2.06. At 1.25 the whole motion runs at half speed
  (a 12 s cycle): the skirt swirls into deep folds and doesn't flare. Its cost doesn't change
  (115 to 120 fps).
- The stage turns no faster than the slowest engine on it, so compared engines stay together.

On the dress form, the satin maxi at each engine's own speed (the demo's): nothing in the form and
no crossing edges on any of them. Veil at 2.47 rad/s, worst edge 1.25, 114 fps; NeDO at 2.47, worst
edge 1.49, 40 fps; Jolt at 1.25, worst edge 1.43, 116 fps.

Coming to rest: Veil and NeDO are still within 7 s of the stop (0.1 to 0.5 cm/s mean vertex speed). Jolt's
satin keeps a slow swing for longer, as it does after a pull (0.6 to 1.2 cm/s on the skirt, 3.5 to
5 cm/s on the long maxi after 5 to 7 s).


## A form that walks

Walk (`?motion=walk`, docs/architecture.md, "A form that walks") bends the legs form at its hips
and knees. To an engine it is the same two calls as the turn, `moveCollider` for each of the 31
capsules and `movePins` for the waistband, every frame before `step`; nothing new was needed from
any of them. What is new for the cloth: two legs passing each other inside a skirt, and trousers
whose legs are pulled apart, front and back, twice a cycle.

How fast: `capabilities.maxStrideSpeed`, the fastest a thigh may swing, rad/s. The walk's own pace
(a cycle of 1.4 s, thighs swinging 13 degrees either side) peaks at 1.02 rad/s; an engine that
takes less walks slower, the whole cycle stretched.

### How fast each engine can walk (Dec 30, 2026)

Each row is 8 s of walking and the stop, on the legs form (nightgowns on the dress form on legs), M1 Pro, Chrome, pixel ratio 1, measured
as for the turn (the deepest vertex inside a collider against the form as it stood on the frame
the cloth was read; the worst edge against its rest length; edges crossing another part of the
cloth). Run it again with
`MOTION_KIND=walk MOTION_SWEEP=<engine> npx playwright test e2e/motion.e2e.ts -g sweep`.

| Engine | Garment | Thigh peak | In the form | Worst edge | Crossings | Fps, walking | After 7 s at rest |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Veil | skirt, satin | 1.02 rad/s | 0 mm | 1.14 | 0 | 116 | 0 crossings, 0.4 cm/s |
| Veil | jeans | 1.02 rad/s | 0 mm | 1.48 | 0 | 116 | 0 crossings, 0.3 cm/s |
| Veil | skirt, satin | 1.53 rad/s | 0 mm | 1.17 | 0 | 116 | 0 crossings, 0.4 cm/s |
| Veil | jeans | 1.53 rad/s | 0 mm | 1.73 | 0 | 116 | 0 crossings, 0.2 cm/s |
| Veil | slip, satin (dress form on legs) | 1.02 rad/s | 0 mm | 1.09 | 0 | 116 | 0 crossings, 0.6 cm/s |
| Veil | maxi, satin | 1.02 rad/s | 0 mm | 1.12 | 0 | 113 | 0 crossings, 0.6 cm/s |
| NeDO | skirt, satin | 1.02 rad/s | 0 mm | 1.05 | 0 | 67 | 0 crossings, 0.0 cm/s |
| NeDO | jeans | 1.02 rad/s | 0 mm | 1.43 | 0 | 30 | 0 crossings, 0.0 cm/s |
| NeDO | skirt, satin | 1.53 rad/s | 0 mm | 1.06 | 0 | 39 | 0 crossings, 0.0 cm/s |
| NeDO | jeans | 1.53 rad/s | 1.0 mm | 1.85 | 0 | 22 | 0 crossings, 0.0 cm/s |
| NeDO | slip, satin | 1.02 rad/s | 0 mm | 1.13 | 0 | 61 | 0 crossings, 0.0 cm/s |
| NeDO | maxi, satin | 1.02 rad/s | 0 mm | 1.27 | 0 | 34 | 0 crossings, 0.1 cm/s |
| Jolt | skirt, satin | 1.02 rad/s | 0 mm | 1.25 | 6, as standing | 94 | 6 crossings, 1.3 cm/s |
| Jolt | skirt, satin | 0.60 rad/s | 0 mm | 1.21 | 0 | 104 | 0 crossings, 0.7 cm/s |
| Jolt | jeans | 0.60 rad/s | 0 mm | 1.37 | 0 | 98 | 0 crossings, 0.2 cm/s |
| Jolt | slip, satin | 1.02 rad/s | 0 mm | 1.14 | 0 | 94 | 0 crossings, 1.4 cm/s |
| Jolt | maxi, satin | 1.02 rad/s | 0 mm | 1.18 | 0 | 78 | 0 crossings, 2.6 cm/s |

Jolt across speeds, in node at 60 frames per second (the real solver, no GPU; the skirt has 4
crossing edges standing still there):

| Jolt at 60 fps | Thigh peak | In the form | Worst edge | Crossings, walking | After 5 s at rest |
| --- | --- | --- | --- | --- | --- |
| skirt, satin | 0.61 rad/s | 0.5 mm | 1.30 | 34 | 4 crossings, 0.6 cm/s |
| skirt, satin | 1.02 rad/s | 0.4 mm | 1.43 | 4 | 4 crossings, 1.3 cm/s |
| skirt, satin | 1.53 rad/s | 0.9 mm | 1.37 | 208 | 0 crossings, 0.9 cm/s |
| skirt, satin | 2.04 rad/s | 1.0 mm | 1.45 | 280 | 0 crossings, 1.0 cm/s |
| jeans | 0.61 rad/s | 0 mm | 1.39 | 0 | 0 crossings, 0.3 cm/s |
| jeans | 1.02 rad/s | 0 mm | 1.59 | 0 | 0 crossings, 0.4 cm/s |
| jeans | 1.53 rad/s | 12 mm | 5.4 | 179 | torn: edges 4.1×, 51 crossings |
| jeans | 2.04 rad/s | 12 mm | 10× | 337 | torn: edges 4.8×, 30 crossings |
| slip, satin (dress form on legs) | 1.02 rad/s | 0 mm | 1.16 | 0 | 0 crossings, 0.5 cm/s |
| slip, satin | 2.04 rad/s | 0 mm | 1.42 | 0 | 0 crossings, 0.5 cm/s |
| maxi, satin | 1.02 rad/s | 0 mm | 1.24 | 0 | 0 crossings, 2.1 cm/s |
| maxi, satin | 2.04 rad/s | 0.9 mm | 1.41 | 0 | 0 crossings, 1.9 cm/s |

The jeans' worst edge (1.4 to 1.5) is at the crotch and the seat, where the two legs pull the
cloth apart; it goes back to its length at rest (1.03 to 1.23 after). Nothing passed into a leg
and no fold crossed another on any engine, the thighs' scissoring included.

What sets the speeds:

- **The walk peaks at 1.02 rad/s**: a calm pace, about 86 steps a minute, chosen for how it reads
  rather than for what the engines take.
- **All three: `maxStrideSpeed` 1.05**, the walk's own pace. Veil and NeDO are clean at it on
  both garments, and still at one and a half times it (the jeans' worst edge grows to 1.7 to 1.9,
  and NeDO falls to 22 fps). Jolt is clean at it too, and at one and a half times it
  its jeans tear at the crotch and its skirt folds through itself while walking (208 crossing
  edges, gone at rest), so its limit is real: the walk must not get faster without measuring
  again.

Known gaps: NeDO drops to 30 fps walking in jeans (its step cost grows with the contacts), under
the 40 where its cloth starts to run in slow motion. The jeans' hems, which rest on the base,
sweep over it as the legs swing. Tops walk on the mannequin (their own form with arms has no legs); measured on Veil only, in
verification.md.
