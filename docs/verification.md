# Verification

What has been checked, where, and what has not. Update it when a check is added or a device is tried.

## Automated

**`npm run check`** (runs in CI on every push and pull request): Prettier, the i18n check (every
string has its Spanish translation), type-aware ESLint, TypeScript strict, and the Vitest unit
tests. The Jolt solver runs for real in node. NeDO runs only on coarse meshes. The check ends with
the production build.

**`npm run test:e2e`** (local only: it needs a real GPU, and CI has none): the production build
served under `/cloth/`, opened in the installed Chrome, headed. Every test fails on an unexpected
console error or warning, a page error, or an HTTP error.

| Spec          | Covers                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------- |
| `smoke`       | A WebGPU adapter exists (strict: no adapter fails); starts on Veil; the engines listed Veil, NeDO, Jolt and switched live; credits, with Veil's MIT license |
| `controls`    | Every panel control on all three engines (styles, fabrics, prints, colors, wind, camera, Shuffle), each in its tab; drag; theme, and the theme set before the app's script loads; keyboard focus kept through a reload; fold; the garment as the panel's title; tabs and the menu from the keyboard, and where focus goes back to; zooming in to every kind of weave |
| `state`       | Shared links open that setup; picks update the URL; switching garments offers only what each is made in and comes back as it was; unknown values fall back; `?debug`; a custom color from the picker, in the URL and back |
| `physics`     | All 24 engine × display × style combinations, sizes XS and XL, try-on bodies, chiffon, velvet, the tee, the hoodie and the shirt in their fabrics, sizes and a try-on body and on the hanger, the jeans and the skirt in theirs, and the breeze: no penetration, no stretch on average and no edge over twice its length; watched over time, the cloth stops bouncing and the breeze sways it, on all three engines |
| `i18n`        | A Spanish browser starts in Spanish, and so does an English-first browser that also lists Spanish; switching to English persists |
| `phone`       | Pixel 7 viewport and touch: folded sheet, open and pick, header tap and handle swipe, one-finger cloth pull; rows of one swipeable line with the pick in view, and the color row's label clear of its swatches; the garment framed above the open sheet, which keeps its height across tabs; comparing from the folded sheet  |
| `recovery`    | Veil (and NeDO) failing at startup falls back to Jolt; NeDO failing on a switch keeps Jolt; Veil failing after its GPU buffers exist still falls back to Jolt; a lost GPU device reloads the same look on Jolt, and a second loss turns WebGPU off for the tab; `?debug` shows why |
| `polish`      | Loading pill during a slow load; one-time drag hint; "What am I looking at?"                |
| `share`       | Save photo downloads a real PNG named after the setup; Copy link puts the URL on the clipboard, or says it couldn't; Record clip downloads a video and locks the controls that would move the camera |
| `compare`     | Two engines side by side from a link (`?compare`, `?compare=jolt`) and from the button; "Compare with" picks the right one; picking the left one; choices reach both; dragging the right cloth; turning it off. Two fabrics on one engine from a link (Veil, Jolt) and from the button; following a new fabric, print, size, garment and body; off for the jeans, with the reason |
| `try-on`      | Comparing sizes: the next size beside the picked one on one engine, its cloth outside its form, the pair following a new size, comparing engines taking over, a Jolt link; entering measurements picks the size that fits, shapes the form, disables smaller sizes and goes in the URL; the standard form undoes it; a shared try-on link prefills the dialog; the fit map turns red where the cloth rests on the form (pixels checked), brings the form from the hanger, goes off with it, and opens from a link on Jolt |
| `slow`        | A too-slow Veil (`?debug&frameDelay=120`): the automatic one switches to Jolt, says why, is remembered and "Try Veil anyway" brings it back; a NeDO asked for by link only gets the switch offered, and the offer closes; a fast Veil is left alone |
| `opening`     | On all three engines the first garment drops in, a gust moves it and it comes to rest; a press before the gust calls it off; nothing plays under reduced motion; the drag hint waits for the gust to pass; a shared link opens its own setup and keeps its address and its breeze |
| `wind`        | The wind's level and side, mirrored in the link and remembered while it is off; a link with any other wind blows it and shows the nearest options; at the top strength each engine leans the way the wind goes, both ways, within the physics limits |
| `veil`        | Veil holds the jeans on the legs form (32 colliders); the breeze reaches it as moving air and sways the slip |
| `embed`       | In an iframe on another page: no panel, the link's setup, an untouched address; the wheel, and a finger beside the cloth, scroll the page; a finger on the cloth pulls it and doesn't |
| `motion` | Sway: the form turns with the garment on all three engines (in the form, worst edge, crossings, at rest after); the button by keyboard, on the phone and in Spanish; reduced motion; Reset on a turned form; Walk: the legs form walks with the skirt on all three engines (the same measures, seen from the front and the side), is offered on the legs form only, one motion at a time, and a new garment starts on a standing form; a speed sweep with `MOTION_SWEEP` (`MOTION_KIND=walk` for the walk) |
| `fallback`    | (`no-webgpu` project) Without WebGPU the demo starts on Jolt, Veil and NeDO explain what they need, and comparing is disabled with a visible reason |

## Frame rate

### Close-ups (Dec 30, 2026)

The weaves, seams and hems (docs/design.md), against the site before them. M1 Pro, Chrome, 1400 ×
900, pixel ratio 2 unless noted (adaptive resolution lowered it), one 3 s sample each while other
work ran on the machine, so read them as about ±10%. "Close" is zoomed in all the way, where the
cloth fills the screen; the camera couldn't get there before.

| Look | Engine | Before | After | After, close |
| --- | --- | --- | --- | --- |
| Slip, satin, form | Veil / NeDO / Jolt | 120 / 93 / 120 | 120 / 89 / 120 | 120 / 73 / 120 |
| Tee, jersey | Veil / NeDO / Jolt | 120 / 81 / 120 | 120 / 80 / 120 | 98 / 61 / 120 |
| Slip, velvet, form | Veil / NeDO | 120 / 50 (ratio 1.5) | 120 / 54 (ratio 1.5) | 93 / 70 (ratio 1.5) |
| Hoodie, fleece | Veil / NeDO | 97 / 80 | 97 / 74 | 53 / 64 (ratio 1.5) |

Every fabric was looked at up close, light, on Jolt (fleece and velvet on Veil too), and the default
view of six looks before and after, light and dark: no visible difference from there.

### Every engine, Veil the default (Dec 14, 2026)

From the Veil gate's final run (docs/veil-gate.md), M1 Pro, Chrome, pixel ratio 2, one engine at a
time, 1400 × 900. GPU is Veil's solver time per frame from timestamp queries (the `?debug` overlay's
`step (GPU)`); NeDO and Jolt don't report it.

| Setup | Veil fps (GPU ms) | Veil in the breeze | NeDO fps | Jolt fps |
| --- | --- | --- | --- | --- |
| Slip, hanger | 120 (3.9) | 120 (3.2) | 114, breeze 102 | 120 |
| Slip, dress form | 120 (3.0) | 120 (3.3) | 102, breeze 97 | 120 |
| Chiffon maxi, hanger | 120 (2.4) | 120 (3.4) | 89, breeze 81 | 120 |
| Hoodie, hanger | 120 (4.7) | 112 (5.1) | 95, breeze 81 | 120 |
| Shirt, hanger | 120 (4.8) | 120 (4.3) | 96, breeze 87 | 120 |
| Satin shirt, hanger | 120 (5.2) | 112 (7.1) | 96, breeze 84 | 120 |
| Jeans, legs form | 120 (2.5) | 120 (2.9) | 86, breeze 90 | 120 |
| Skirt, legs form (Dec 30) | 120 (2.1-3.5) | not measured | 56-77 | 120 |

Veil's untangling costs 0–2 ms of GPU time (4 ms on the satin shirt in the breeze). Veil has not
been measured on a phone, in Safari or in Firefox yet; `?debug` on the device shows its fps and GPU
time. The tables below are from before Veil.

Measured on Dec 12, 2026 on an Apple M1 Pro (macOS 15.7, Chrome 159) in a 1400 × 900 window.
Each figure is the median `?debug` readout over 5 s, after 5 s of settling. The display refreshes at
120 Hz. **Step** is the CPU time of `engine.step` per frame: NeDO's real work is on the GPU and
doesn't show there.

| Pixel ratio | Engine | Display | Fabric | fps | Step (CPU, ms) |
| ----------- | ------ | ------- | ------ | --- | -------------- |
| 1           | NeDO   | hanger  | satin  | 90  | 0.13           |
| 1           | NeDO   | hanger  | lace   | 120 | 0.11           |
| 1           | NeDO   | form    | satin  | 120 | 0.11           |
| 1           | NeDO   | form    | lace   | 120 | 0.12           |
| 1           | Jolt   | any     | any    | 120 | 2.6–2.8        |
| 2           | NeDO   | hanger  | satin  | 58  | 0.16           |
| 2           | NeDO   | hanger  | lace   | 56  | 0.14           |
| 2           | NeDO   | form    | satin  | 85  | 0.13           |
| 2           | NeDO   | form    | lace   | 84  | 0.16           |
| 2           | Jolt   | any     | any    | 120 | 2.6–2.7        |

Added later the same night (pixel ratio 2, median over 5 s):

| Engine | Display | Fabric  | Breeze | fps |
| ------ | ------- | ------- | ------ | --- |
| NeDO   | form    | satin   | off    | 83  |
| NeDO   | form    | satin   | on     | 81  |
| NeDO   | form    | chiffon | off    | 68  |
| NeDO   | hanger  | satin   | off    | 57  |
| NeDO   | hanger  | chiffon | off    | 56  |
| Jolt   | form    | chiffon | on     | 120 |

Comparing (pixel ratio 2 unless noted, after 12 s):

| Compare | Engines | fps |
| ------- | ------- | --- |
| engines | NeDO + Jolt | 69 |
| sizes, two NeDO worlds (not shipped) | NeDO × 2 | 30, at pixel ratio 1.25, in slow motion |
| sizes, one world (shipped) | NeDO | 55 (pixel ratio 1) to 74 |
| sizes | Jolt | 120 (step 5 ms for both cloths) |

How each fabric sways on Veil (slip, size S, hanger, default breeze, 9 s after a 1.5 s ramp, Dec 30),
the basis for the ranking in `src/contrast.ts`: how far the centroid ranges, and the mean vertex speed.

| Fabric | Range, cm | Speed, cm/s |
| --- | --- | --- |
| denim | 12.6 | 9.0 |
| velvet | 18.4 | 11.3 |
| lace | 19.6 | 13.3 |
| cotton | 20.2 | 12.2 |
| jersey | 21.7 | 12.1 |
| chiffon | 21.7 | 13.6 |
| lace trim | 21.8 | 14.0 |
| satin | 21.9 | 13.7 |
| modal | 22.3 | 12.8 |

Only denim and velvet stand clearly apart; the rest are ranked by how softly they fold.

Comparing both engines side by side (pixel ratio 2): form 85 fps, hanger 60, chiffon on the form
69. That is the same as NeDO alone: Jolt runs on the CPU while NeDO uses the GPU.

What it says:

- **Jolt** is CPU-bound and cheap: 2.6–2.8 ms per frame at 120 Hz on one core leaves plenty of
  headroom, at any resolution.
- **NeDO** shares the GPU with the render. At pixel ratio 2 (any Retina screen) it runs at 56–85
  fps. The hanger is slower than the dress form, and readings vary between runs (90 vs 120 at
  ratio 1 on the same setup). The adaptive resolution (see architecture.md) steps down only below
  50 fps, so it leaves this Mac at full resolution.
- **The breeze is free**: it only changes the gravity vector each frame. Since NeDO takes it at
  1.8× (Dec 13, `WIND_GAIN`), both engines sway the slip about as far: hanger 19 cm (NeDO) vs 17
  (Jolt), form 8 vs 8, with NeDO at 108–120 fps at the default window size (docs/engines.md).
- **Chiffon costs about 15 fps on NeDO** on the form: blended, double-sided cloth is drawn in two
  passes (back faces, then front). Lace pays the same, but its holes are alpha-tested away.
- For comparison: before the drape tuning (Dec 12, first run), NeDO ran at ~26 fps at half speed.

**After the inertial first guess** (NeDO, docs/engines.md; frames counted with
`requestAnimationFrame` over 2 s at pixel ratio 2, 15 s after load): hanger satin 106 fps, form
satin 96, form chiffon 92, hanger maxi lace 82, hanger cotton 116 (before: hanger satin 79, form
satin 93). The cloth now comes to rest, so the GPU does less contact work per substep.

To measure on another device, open `?debug` and read the overlay (fps, pixel ratio, step time).

### How strong the wind may get (Dec 30, 2026)

Strengths from 1 to 4 times the breeze on an M1 Pro, on the slip (satin), the maxi (chiffon), the
shirt (chiffon, XS), the tee (jersey) and the hoodie on the hanger, and the chiffon maxi on the form.
Worst of about 5 s each, against the physics specs' limits: 250 crossings beyond the cut, an edge at
2 times its length, 10 mm inside the form. NeDO never crossed and nothing went inside the form.
Measured before chiffon got its finer mesh on Veil (#134).

| Strength | Veil crossings | Veil edge | Jolt crossings | Jolt edge | NeDO edge |
| --- | --- | --- | --- | --- | --- |
| 1 | 14 | 1.36 | 13 | 1.55 | 1.19 |
| 1.5, four directions (NeDO: one) | 242 | 1.56 | 56 | 1.75 | 1.20 |
| 2 | 359 | 1.39 | 34 | 1.61 | 1.30 |
| 3, four directions | 397 | 1.68 | 79 | 2.26 | 1.33 |
| 4 | 238 | 1.70 | 78 | 2.05 | 1.55 |

Veil's crossings are short tangles: a fold of the slip goes through itself and comes out within about
4 s. At 2 and 3 the slip spent 10 and 7 of 36 readings over 100 crossings, and it shows; at 1.5 none
in 36 with a steady wind, though a change of wind can still start a brief one (235 and 242, inside the
limit). So the slider stops at 1.5 (`WIND_LIMITS` in `src/scene/breeze.ts`). A higher top looks
livelier, and is that one number away once Veil keeps the slip apart in it.

### Jolt with self-collision (Dec 13)

Physics e2e after the self-collision pass was turned on (#83) and its push capped (the hoodie), M1
Pro, Chrome, 5 s from rest. Worst edge is the longest edge over its rest length, now bounded at 2
in the spec:

| Garment on Jolt | Penetration | Mean stretch | Worst edge |
| --- | --- | --- | --- |
| Nightgown, 6 styles × 2 displays, sizes, bodies, chiffon, velvet | 0.0 mm | 0.996–1.000 | 1.08–1.17 |
| Tee: jersey, cotton, XS, XL, a 107-60-84 body | 0.0 mm | 0.995–1.000 | 1.26–1.63 |
| Hoodie: fleece, jersey, XS, a 107-60-84 body | 0.0–0.7 mm | 0.993–0.998 | 1.49–1.75 |

NeDO for comparison: 0.0 mm, 1.001–1.003, worst 1.04–1.20. Before the cap, Jolt's hoodie reached
3.0–7.8 mm inside the form and a worst edge of 2.2 (in node, flickering up to 3.4); the cause and
the measurements are in docs/engines.md. The pass costs Jolt 0.4–0.7 ms of a 2.7–3.9 ms step.

### Tee drape (Dec 13)

The tee's body falls in soft side folds from the bust instead of a smooth tube (`TopParams.drape`,
see architecture.md). Compared from the front, the side (60°) and the back on both engines:

| Drape (waves, slack, start, ease) | Result |
| --- | --- |
| none (before) | smooth tube, straight hem |
| 8, 12%, 0.2, to the hem | a slightly wavier hem, nothing else |
| 6, 25%, 0.15, to the hem | a flared trapeze with fluted hem corners: reads as a swing top |
| **6, 25%, 0.1, over 0.25 (shipped)** | soft folds falling from the bust down the sides, the hem a little wider |

Same vertex count (1,654), so no cost: NeDO 93–95 fps at pixel ratio 2 (jersey, cotton). Jolt with
its self-collision pass turned off drapes the same, so the pass doesn't stiffen the folds (they are
about 18 cm apart, its thickness one edge, 2.5 cm). Physics e2e for the tee (jersey, cotton, XS, XL,
a try-on body), both engines: 10/10 pass. The folds stay soft rather than deep; the hem swings out a
little more than a fitted tee would.

### Drop-shoulder tee (Dec 13)

More slack in the waves only gave softer folds and more of a swing top, so the tee got a
different cut: a relaxed, boxy drop shoulder. Compared with screenshots from the front and the side,
on the form with arms and on the hanger, on both engines:

| Cut | Result |
| --- | --- |
| the drape tee (before) | soft folds, the hem flaring out a little; an A-line trapeze on the hanger |
| A: shoulder 4.5 cm out, armhole 4 cm lower, chest 3 cm wider, waves kept | a deeper fold under one arm; still flares |
| C: shoulder 6 cm out, armhole 6 cm lower, boxy (hem as wide as the chest), no waves | reads as a boxy tee, but smooth: no folds at all |
| D: C with waves (6, 20%) | straight sides, a deep fold under each arm on NeDO |
| E: C, a wider hem, 8 shallower waves | soft front, moderate side folds |
| F: D, 3 cm deeper front to back | the deepest side folds, but square shoulders that stand out like a box |
| **G: F with the shoulder 4.5 cm out and the armhole 5 cm lower (shipped)** | deep folds hanging from under both arms, straight sides, no swing, shoulders following the arms |

The shipped tee at size S: chest 43 by 27 cm and the same at the hem, no waist shaping, armhole 26
cm below the shoulder line, sleeve radius 8 cm, waves 6 at 20% slack. The hoodie and the shirt keep
their set-in shoulders. 1,808 vertices instead of 1,654. NeDO at pixel ratio 2 on the M1 Pro: 94
fps on the form and 102 on the hanger (it was 99 and 94, a run-to-run spread). In node, 10 runs of
the two hanger tees through a drag and the breeze: Jolt's worst edge peaked at 1.53 (jersey) and
1.85 (cotton, XL; it was 1.47), under the 2× bound, with no frame over 1.9. In Chrome, the tee's
physics specs 3 times each (form, sizes XS and XL, cotton, a try-on body, the hanger) passed 42/42:
no penetration, worst edge in the breeze 1.32 (NeDO, jersey, on the hanger); Jolt's crossings on the
hanger 118–119 at rest and 115–144 in the breeze in jersey (bound 250). It is a looser tee than
before: it reads as an oversized drop-shoulder tee rather than a fitted one.

### Fitted tee, a second tee style (Dec 13)

The drop-shoulder tee left no fitted one, so the tee got a Style row: Oversized (the shipped cut,
the default) and Fitted (`?garment=tee&style=fitted`). Compared from the front and the side on
both engines, on the form with arms and on the hanger, in dusty blue:

| Fitted cut | Result |
| --- | --- |
| near the old set-in tee: chest 38 × 22.4 cm, hem 39 × 26, 7% waist shaping, waves at 12% | Jolt: an A-line trapeze from the bust on the form, a swing top; NeDO a little flared |
| hem as wide as the chest (37.6 × 22 cm), 12% waist shaping, waves at 10% | straight sides, a slight flare at the hem on Jolt |
| **hem 36.4 × 24.4 cm (shipped)** | reads as a fitted tee on both engines: close at the shoulders and the bust, straight down the sides, soft folds below the bust; on the hanger the sides fall straight below the sleeves, with no pinch under the arm |

The shipped fitted tee at size S: shoulder seams 2.5 cm past the arm's joint and armholes 21 cm
below the shoulder line (as the hoodie and the shirt), sleeve radius 6.5 cm, 1,654 vertices (the
oversized tee 1,808). It hangs straight from the bust rather than in at the waist: the form has no
give, so the waist shaping only keeps the hem from flaring. NeDO at pixel ratio 2 on the M1 Pro:
92–104 fps on the form and 96–120 on the hanger (the oversized tee 80–102 and 94–120 in the same
runs); Jolt 120 fps, 2.6–3.2 ms per step (form), 2.3–2.6 ms (hanger). No console errors.

Physics e2e for the fitted tee (jersey, cotton, XS, XL and a 107-60-84 body on the form; jersey and
cotton XL on the hanger), both engines, with the tee's other specs, the state specs and the
no-WebGPU fallback: 75/75. No penetration; worst edge on the form NeDO 1.04–1.08, Jolt 1.13–1.22;
on the hanger, worst edge in the breeze NeDO 1.05–1.14, Jolt 1.22–1.27, and crossing edges added
by Jolt 24–43 at rest and 42–50 in the breeze (the oversized jersey tee 101 and 113; bound 250).
The Jolt hanger tee specs 5 times each (`--repeat-each 5`): 20/20. Fitted, worst edge in the breeze
1.21–1.29; crossing edges added 24–53 at rest and 12–115 in the breeze (the oversized tee in the
same runs: 1.17–1.30, and 42–115 at rest, 43–123 in the breeze).

The hanger rules for flat tops are unit tested on the fitted tee too: even columns along the
outline with no edge under the contact thickness, the armhole span, the sleeves' layer gap (sampled
past the body's sides, since the set-in sleeve reaches less far out than the dropped one) and the
sleeves a layer gap clear of the panels.

### Shirt collar laid on the shirt (Dec 13)

The collar's edge used to be cut in the air (out 3 cm and down 3.5 cm from the stand, longer at
the points), so from the side the points stood off the chest and, on Jolt, the back stood out like
a shelf. Now each edge slides back level until it rests on the shirt (`lieOnShirt`, see
architecture.md). Compared in dusty blue from the front, 45° and 90° on both engines:

| Edge | Result |
| --- | --- |
| cut in the air (before) | crisp points that stand off the chest; Jolt's back is a shelf |
| on the form, 12 mm | flat, but the points sink under the shirt (it is built looser than that) |
| on the shirt as built, 5 mm over it | Jolt flat; NeDO's shirt settles closer, so its points lift again |
| **on the shirt, taken to settle within 1.5 cm, points 1.3 (shipped)** | Jolt lies flat, back and points; NeDO's back lies flat and its points lift only at the tips |

The points read a little softer from the front than before, since they lie flat and cast less
shadow. Jolt has a self-collision pass between collar and shirt; NeDO has none and relies on the
rest shape. Same vertex count (2,354). NeDO 79–89 fps at pixel ratio 2, Jolt 120. Physics e2e
for the shirt (cotton, satin, chiffon, XS, a try-on body), both engines: 10/10 pass. A new unit
test checks every collar edge vertex starts within 2.2 cm of the form in every size; before,
the points started 3.5 cm or more off it.

### Tops on the hanger (Dec 13)

Physics e2e for the tee (jersey; cotton in XL), the hoodie (fleece) and the shirt (cotton; chiffon in
XS) on the hanger, both engines, M1 Pro, Chrome: 10/10 pass. Each settles, takes a drag across the
body, then 4 s of breeze. Crossings are edges through the cloth's own triangles, counted over those
the cut already has at rest (the rest shapes of tops contain some, where sleeve and body meet):

| Engine | Penetration | Worst edge at rest | Worst edge in the breeze | Crossings added |
| --- | --- | --- | --- | --- |
| NeDO | 0.0 mm | 1.05–1.09 | 1.04–1.11 | 0 (shirt cotton: 2) |
| Jolt | 0.0 mm | 1.22–1.47 | 1.23–1.56 | ≤ 11; the jersey tee 58 at rest, 123 in the breeze |

The jersey tee's crossings on Jolt are its front and back pressed together in folds, not sleeves
through the body: looked at from the front, back and side, in the breeze and after a drag, on both
engines, the sleeves hang down the sides and swing outside the body. Every top stays on the bar
(highest point over 1.7 m). The first try kept the form's round cut: on Jolt the tops hung with a
bust on an empty hanger (bend constraints keep their rest curvature), so the hanger cut is 45% as
deep. Long sleeves read well on both engines, so all three tops are offered on the hanger. (Jolt's
shirt collar stood up at the back on the hanger: fixed in the polish round below.) Screenshots: desktop front, back (180°)
and side (90°) on both engines; Pixel 7 in English and es-AR with the panel open (the Display row
shows Hanger / Dress form) and closed.

### Polish round: hanger sleeves, collars, jeans stripes (Dec 13)

M1 Pro, Chrome, both engines. Every shot here ran at 120 fps but one NeDO side view at 96.

- **Tee sleeves on the hanger.** From the side the short sleeves stood out like wings, and the body
  hung as a sheet with a cone at the neck. The sleeves (`sleeveDepth`) and a bare neckline are now
  cut at 25% depth on the hanger. Jolt's sleeve lies along the body. NeDO's is narrower, though
  still a little belled. The fronts read as before.
  - #110 also cut the body to 25%. After merging, the full suite on main failed once: Jolt's
    jersey tee pressed front and back together, at 251 crossings in the breeze against a bound of
    250.
  - #114 sets the body to 33% (`HANGER_TOP_DEPTH`), with the sleeves and neckline still at 25%:
    111–128 crossings at rest and 91–149 in the breeze, over 4 runs.
  - At 45% with flat sleeves, Jolt's side view went back to a cone and the front showed a bust.
- **Shirt collar on the hanger.** It stood up at the back as a band on both engines. With no
  colliders, `lieOnShirt` never stopped, and the fall dropped straight down over the stand. With
  the form's capsules passed for the collar alone (`collarForm`), it lies on the yoke at the back,
  and the points spread at the front.
- **Shirt collar points on the form.** They stood 1–2 cm off the chest on NeDO, and less on Jolt.
  They started about 1 cm inside the shirt, which hangs about 3 cm out from the front of the neck,
  and the solvers pushed them out tilted. With `COLLAR_SETTLED` at 3 cm they start on the shirt and
  lie flat on both engines. The back is unchanged.
  - Shirt e2e (form and hanger): 14/14.
  - The collar unit test now checks the edge lies on the shirt around it, within 1 cm of that
    shirt's distance from the form. It still fails on the old in-the-air cut.
- **Striped jeans' inner legs.** They read as a grey strip: at mid-leg the inner side ran 5× the
  outer side's stripes per radian. Now the legs ease into even spacing around the leg, with the
  print's jump at the middle of each inseam. A unit test bounds the spread at mid-leg below 1.3×
  (it was 4.96×). Jeans e2e: 8/8.

### Jolt's worst edge on the hanger (Dec 13)

Jolt's tops on the hanger failed the physics e2e now and then with nothing changed: in the breeze
their worst edge measured 1.31–2.14 (hoodie) and 1.32–2.01 (shirt) over five runs, against a bound
of 2×. Replayed in node (settle, a drag at the hem, then the breeze, with jittered frame times),
the worst edge spiked for 1–26 frames at a time, from two causes:

- **Soft threads.** Jolt guesses from the rest shape which edges are the diagonals of quads, and
  gives only those the soft shear compliance. On the tops' skewed cells it also took about 500 of
  the hoodie's 7000 edges that run along rows and columns, and the hoodie's rib rows stretched to
  2.3×. Meshes built from quads now pass their diagonals (`ClothSpec.shearEdges`), and Jolt keeps
  every other edge stiff (see engines.md).
- **Slivers at the side seams.** The hanger's flat cut (33% deep) spaced its 48 columns by angle,
  so they crowded at the sides: 5 mm apart there, 25 mm at the front. A few millimeters of solver
  error doubles a 5 mm edge. The cut now spaces them evenly along the outline (`evenColumns`).

Ruled out: no self-collision (spikes of 2.0–2.4 without it), 6 or 8 iterations, 1/240 s steps,
distance bends, geodesic or no long-range attachments. Stiffer shear everywhere (1e-4) calmed the
shirt and the tee but not the hoodie (2.11), and would stiffen every drape.

Node, 20 runs per case, worst edge through 3.6–4.4 s of breeze (peak) and at its end:

| Case | Peak before | Peak after | End before | End after |
| --- | --- | --- | --- | --- |
| Hoodie, fleece | 1.91 (max 2.31) | 1.56 (max 1.81) | 1.45 (max 1.92) | 1.35 (max 1.81) |
| Shirt, cotton | 1.63 (max 2.36) | 1.50 (max 1.57) | 1.34 (max 1.38) | 1.31 (max 1.42) |
| Shirt, chiffon, XS | 1.91 (max 2.29) | 1.45 (max 1.74) | 1.48 (max 1.68) | 1.26 (max 1.52) |
| Tee, jersey | 1.83 (max 2.31) | 1.43 (max 1.49) | 1.36 (max 1.48) | 1.17 (max 1.31) |
| Tee, cotton, XL | 1.47 (max 1.56) | 1.45 (max 1.52) | 1.28 (max 1.43) | 1.19 (max 1.33) |

Medians, with the maximum over the 20 runs. Before, the first four cases went over 1.9 in runs of
1–26 frames; after, no frame of the 100 runs did. In Chrome on the M1 Pro, the five hanger tests
ran 5 times each on both engines (50/50): Jolt's worst edge in the breeze measured 1.22–1.39
(hoodie), 1.20–1.23 (shirt), 1.19–1.27 (chiffon), 1.23–1.28 (jersey tee) and 1.18–1.23 (cotton
tee, XL); NeDO's 1.04–1.12. The whole physics spec passed too (90/90), with the jeans and the tops
on the form now passing their diagonals as well. Jolt's step costs the same (the same
constraints, some stiffer): 5.4 ms per frame for the hoodie in node either way.

The same tests with both changes switched off, 4 runs in Chrome: Jolt's worst edge 1.28–1.90
(hoodie), 1.34–1.40 (shirt), 1.33–1.39 (chiffon), 1.26–1.43 (jersey tee), 1.24–1.37 (cotton tee).
Crossings added in the breeze, before → after: jersey tee 116–130 → 30–49, chiffon shirt 27–31 →
75–110, cotton shirt 0–4 → 7–47 (bound 250). Looked at from the front and the side on both
engines: Jolt's shirt and hoodie sleeves now hang beside the body, as NeDO's do, instead of
tucked behind it. Two costs: NeDO's shirt collar on the hanger lies crumpled instead of in crisp
points (the even columns put more of them in the neckline, so the collar is cut finer), and both
engines show a small pinch under the arm. Spacing only the columns across the side seams kept the
collar but left the shirt's spikes at the armpit corners (up to 2.13 in node), so it wasn't
adopted.

**Collar restored on NeDO (Dec 13, 2026).** Only Jolt needs the even spacing: each engine now
says so (`EngineInfo.capabilities.evenEdges`), and the hanger cut spaces columns evenly only for
Jolt. NeDO's cut is back to columns spaced by angle, and its shirt collar on the hanger has its
crisp points again (screenshots front and side, both engines; Jolt unchanged). The hanger physics
specs, 5 repeats each on both engines, passed 50/50; worst edge in the breeze over the repeats:
NeDO 1.07–1.12, Jolt 1.25–1.35 (bound 2×). Jolt's small pinch under the arm remains.

**No pinch under the arm (Dec 13, 2026).** The pinch came from the armholes, not from the
diagonals or the pins: spaced evenly along so flat an outline, Jolt's columns are about 1.7 cm
apart at the side seams instead of 0.5 cm, so the 4 columns each armhole spans reached 3 cm further
into the front and back (x 0.132 m instead
of 0.165 m on the tee), and the sleeve hanging from that 6 cm underarm pulled the body's sides in
below it. The armholes now span as many even columns as reach the same width (`armholeSpan`, 2 on
every top). Looked at front and side, zoomed under the arm: Jolt's tee, shirt and hoodie sides fall
straight below the sleeves, the dark pocket at the hoodie's and the shirt's armpits is gone, and
the sleeves hang closer to the body, as NeDO's do (NeDO's cut is unchanged). In node, 10 runs of
each of the five hanger cases through a drag and the breeze: no frame over 1.81 (hoodie), the
others under 1.76. In Chrome, the Jolt hanger specs 5 times each passed 25/25, worst edge in the
breeze 1.14–1.26 (was 1.25–1.35); crossing edges at rest, counting the cut's own, jersey tee
105–116 (was 143–146), cotton tee XL 130–136 (was 137–144); in the breeze, jersey tee 82–129 (was
143–148), all under the bound of 250. The unit test for `shearEdges` now uses a stronger wind, since this hoodie no longer spikes in the
old one: worst edge 2.13 without the declared diagonals, 1.49 with them.

### Finer tops (Dec 13, not adopted)

Would a denser mesh give the tee and the hoodie side folds? Both were built at about 1.55× and
1.75× the vertices (60 and 64 columns, rows 2.0 and 1.9 cm apart instead of 48 and 2.5) and
compared from the front and the side on both engines, at pixel ratio 2:

| Mesh | Tee vertices | Hoodie vertices | NeDO tee / hoodie fps | Jolt tee / hoodie step |
| --- | --- | --- | --- | --- |
| shipped | 1,654 | 2,428 | 85–91 / 81–88 | 2.7–3.0 / 3.8–3.9 ms |
| 1.55× | 2,566 | 3,736 | 62–65 / 55–57 | 4.1 / 5.6–5.7 ms |
| 1.75× | 2,924 | 4,165 | 59–67 / 45–48 | 4.6 / 6.3–6.5 ms |

No new folds appeared: the tops drape the same, a little smoother on NeDO at most. NeDO's hoodie
falls below 60 fps already at 1.55×, so the shipped mesh stays. Side folds need something other
than resolution (a looser cut at the sides, or a fabric that buckles more).

### Linux (Dec 12, 2026)

Ubuntu 24.04, NVIDIA RTX 3070 Ti (driver 580), Chrome 158, X11, 1400 × 900, pixel ratio 1.

- **WebGPU needs flags.** Without `--enable-unsafe-webgpu --enable-features=Vulkan` (in
  `chrome://flags`: "Unsafe WebGPU Support" and "Vulkan") the adapter is null, so the demo starts on
  Jolt and tells Linux visitors how to turn them on. `playwright.config.ts` passes those flags on
  Linux.
- **With the flags, NeDO runs at 3–6 fps**, and so does the [Vercel NeDO
  demo](https://vercel-nedo.vercel.app) on the same machine (6 fps). The GPU is not the problem
  (about 10 % busy; NeDO's compute pass takes 3.7 ms per substep by timestamp queries). **Cause:
  Chrome validates every indirect dispatch on the CPU, about 0.6 ms each, and NeDO issues about
  530 per frame** at our settings (Jolt issues none). A 60-line page reproduces it with nothing of
  NeDO: 500 direct dispatches run at 60 fps, 500 indirect at 3 fps. With
  `--enable-dawn-features=skip_validation` (a debug flag visitors can't set, and unsafe) the same
  NeDO runs at 60 fps. The dispatches are inside nedo-web-sim's solver, and no option removes them.
  The owner decided (Dec 12, 2026) to wait for Chrome rather than patch it: on Linux the demo
  switches to Jolt on its own when NeDO runs that slowly (architecture.md, "Too slow to keep").
  `--ignore-gpu-blocklist`, ANGLE on Vulkan, `--use-vulkan=native`, `disable_robustness` and
  turning off lazy clears don't change it. Jolt runs at 61 fps (the display's refresh).
- **The switch to Jolt, for real** (no `frameDelay`, Chrome with the flags, desktop and Pixel 7
  emulation, English and Spanish): the notice appeared 25–26 s after the page opened, on Jolt, with
  `engine=jolt` in the URL and the browser remembered; a second visit started on Jolt directly.
  That run had the monitor off (1 fps everywhere), so it includes NeDO's slow load at 1 fps; with
  the screen on, NeDO runs at 3 fps and loads faster.
- **Measurement pitfall: keep the monitor on.** When the desktop's screen blanks (GNOME's idle
  delay, 10 minutes) every WebGPU canvas drops to 1–2 fps, Jolt included: X falls back to a
  roughly 1 Hz fake vblank. Headless Chrome there only gets SwiftShader. So GPU numbers from that
  machine need its screen on.
- **e2e:** 81 of 83 pass (10.9 min). Two fail because NeDO is that slow: Record clip gets about
  3 frames a second (a 350 KB file instead of 10 MB), and the fit map hasn't settled in time
  (4.7 % snug against 5 %). The adapter there has no `shader-f16`, so NeDO runs in fp32.

## The full run (Jan 1, 2027)

Every spec on one commit, `main` at `a6623fc` (Veil `6120c72`), on the M1 Pro in Chrome, a chunk at a
time: 305 passed, 1 failed, and the 20 speed sweeps skip unless asked for (326 tests). The build was
served on another port; nothing else differed from `npm run test:e2e`.

| Project | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| `webgpu` | 302 | 1 | 20 |
| `no-webgpu` | 3 | 0 | 0 |

**The one that failed**: `motion`, the hoodie on the mannequin (Veil), by its crossings at rest after
Sway and Walk: 13 edges, against a limit of 10 over what it had standing (0). Alone it passed 3 of 3, with
0, 7 and 2. The crossings aren't new: in a shorter script of the same moves, eight runs on each side of the two last Veil merges
(#181, #182; six readings a run and another 6 s later), the most in a run was

| Cloth | Veil | Most crossing edges at rest, per run |
| --- | --- | --- |
| `6341042` (#180) | `61d6d4e` | 2, 2, 10, 0, 2, 4, 2, 4 |
| `a6623fc` (#182) | `6120c72` | 0, 12, 2, 0, 2, 5, 14, 9 |

It is the same few edges each time, on both: the hood's root beside the neck, mostly on one side. They
cross and part from one reading to the next. Eight runs are too few to say whether `6120c72` has more
of them. Nothing of it was seen in the frames. The limit was not changed.

Near a limit, but passing: Jolt's jeans on the walking mannequin go 14.4 mm into a leg (limit 15; 11.0 mm
before).

## The full run (Dec 30, 2026)

Every spec, on the M1 Pro in Chrome, a chunk at a time. It was not one run on one commit: `main` and
the Veil pin moved while it ran. "New tests" are the ones added in the same PR as this section, plus
the one that failed, below.

| Chunk | Commit | Veil | Result |
| --- | --- | --- | --- |
| Live page, by script: starts on Veil, switches to each engine, the opening and its gust, the skirt turning from a link, `?embed`; no console errors | `86e17c7`, before #143-#145 | `fdb2fb6` | passed |
| `physics`, all three engines | `86e17c7` | `fdb2fb6` | 180 of 180 |
| `compare`, `controls`, `embed`, `i18n`, `opening`, `phone`, `polish`, `recovery` | `456a81c` + new tests | `e60d7bf` | 45 of 45 |
| `motion`, `share`, `slow`, `smoke`, `state`, `try-on`, `veil`, `wind`, `fallback` | `456a81c` + new tests | `e60d7bf` | 43 of 44; the 20 speed sweeps skip unless asked for |
| `physics` on Veil again, for the new pin | `456a81c` | `e60d7bf` | 60 of 60 |
| `physics` on NeDO and Jolt again, the hoodie and chiffon only, for the new hood | `456a81c` | - | 18 of 18 |

So NeDO's and Jolt's physics ran on `86e17c7` except for the hoodie and chiffon.

**The one that failed** is a new test, left out of the suite for now: Veil's chiffon maxi on the
turning form in the strongest breeze. Its worst edge reached 2.23 times its length at rest, against a
limit of 2.2. Nothing went into the form, and it ran at 116 fps or more. The cause is unknown
(docs/backlog.md, V6; looked into below). NeDO reached 1.41 (as low as 52 fps) and Jolt 1.89.

Not covered by this run:
- anything merged after `456a81c`, such as the forms that walk (#146, #147), beyond each PR's own specs;
- the slip's fps in a hard pull on Veil `e60d7bf`: the figures in docs/engines.md are from `b7d7254`;
- Veil's atomic adds, and its limit on substeps when the GPU is slow, on an iPhone.

### Veil 96c250e (Dec 30, 2026)

Veil `96c250e` pushes a cloth that is stuck in a tangle clear of it. Measured as `1629991`, the same
code before its docs, against the pin before it. Cloth `456a81c`, so the hoodie and the shirt are from
before the tops were recut (#151). M1 Pro, Chrome, pixel ratio 2, two runs per version (run 1 / run 2).
Crossings are edges through the cloth beyond those in its cut; fps is frames counted each second.

| Scene | `e60d7bf` | `1629991` |
| --- | --- | --- |
| Hoodie, form, at 20 s: worst edge | 1.46 / 1.42 | 1.41 / 1.44 |
| Hoodie, hanger, at 20 s: worst edge | 1.39 / 1.36 | 1.38 / 1.43 |
| its crossings, median (most) | 5 (11) / 5 (11) | 4 (5) / 5 (15) |
| Satin skirt, default breeze: worst edge; most crossings | 1.19; 1 / 1.15; 1 | 1.16; 0 / 1.18; 0 |
| Satin skirt, turning, no breeze: the same | 1.14; 1 / 1.14; 0 | 1.15; 0 / 1.17; 0 |
| Satin shirt, 10 s after a hard pull: crossings | 0 / 0 | 0 / 0 |
| Satin shirt, breeze: crossings, median (most) | 9 (49) / 0 (38) | 9 (38) / 7 (103) |
| its lowest second, fps | 101 / 103 | 120 / 107 |
| Chiffon maxi, turning, strongest breeze: worst edge | 2.12 / 2.40 | 2.45 / 2.19 |

Nothing is clearly worse. The median was 120 fps in every scene. The hoodie never fell under 119, so
the 107 fps (form) and 77 fps (hanger) measured earlier were not reproduced.

The chiffon maxi does the same on `fdb2fb6` (2.44 / 2.37), so no pin caused it. It is always the same
edge, at the middle of the front neckline, about 3.2 s into the turn, over 2.2 times its length for
0.5-0.8 s in 4 of 6 runs. In the worst frame of one run, the neckline has ridden about 11 cm up around
the neck, the dress is twisted and the straps stand out in loops.

The hoodie and the satin shirt after the recut (#151), Cloth `ca6a39b`, Veil `96c250e`, two runs each:

- the hoodie's worst edge is 1.42 / 1.42 on the form (12 crossings at rest) and 1.40 / 1.43 on the
  hanger (4 crossings), at 120 fps;
- the shirt in the breeze crosses itself by at most 46 / 34 edges for a moment, none at the end, and its
  lowest second is 113 / 120 fps.

### Veil 61d6d4e (Dec 30, 2026)

On a turning form, a chiffon nightgown in the breeze slid round the neck and rode up. More friction on
the cloth made it worse (at friction 4, 171 degrees of lag and a worst edge of 6.57), which pointed at
the form's surface: Veil took a capsule's motion from its axis, so the torso's horizontal capsules
looked still at the front and back. `61d6d4e` counts the turn at each point of the surface. Measured
as `6437f1b`, the same solver code. Cloth `ca6a39b`, M1 Pro, Chrome, two runs per version unless
noted, 7 s of motion. Lag is the most the front neckline (for the skirt, the hem) turned away from
the form.

| Scene | `96c250e` | `6437f1b` |
| --- | --- | --- |
| Chiffon maxi, strongest breeze: lag, degrees | 73 / 77 | 48 / 48 |
| its neckline up, cm; worst edge | 6.9; 1.84 / 7.3; 1.96 | 1.1; 1.47 / 1.2; 1.45 |
| Chiffon maxi, default breeze: lag; up; worst edge | 72; 6.2; 1.67 / 73; 6.3; 1.66 | 39; 0.5; 1.33 / 36; -0.3; 1.37 |
| Chiffon slip, strongest breeze (one run): lag; up; worst edge | 88; 9.4; 1.67 | 46; 0.6; 1.35 |
| Satin slip, no breeze: lag; worst edge | 52; 1.27 / 51; 1.27 | 41; 1.19 / 40; 1.18 |
| Satin skirt, no breeze: lag; worst edge | 24; 1.16 / 24; 1.16 | 24; 1.14 / 23; 1.14 |
| Satin skirt, default breeze: lag; worst edge | 39; 1.43 / 41; 1.40 | 33; 1.28 / 31; 1.22 |

The median was 120 fps in every scene. Frames looked at for the maxi, the satin slip, the skirt turning
and walking, and the robe over the slip: the skirt still flares and swings, and no bodice sticks in odd
folds. Left to watch: the satin skirt in the default breeze had 31 crossings for a moment in one run, none
in the other; the satin slip shows a deep, narrow fold down the back by the stand in the breeze; and the
neckline still lags 35-50 degrees.

### Veil 6120c72 (Jan 1, 2027)

A pinch bunches the cloth against itself. Veil used to keep untangling it, so held cloth shook. Since
`c8fcd75`, cloth within about 30 cm of a hand that stays still falls asleep: it moves only 2% of its way
until the hand moves or lets go. Since `6120c72` it stays awake while a collider or a pin moves too, so held
cloth follows a mannequin that sways or walks, and shakes there as before.

Each run pulls the cloth up about 40 cm, holds it and lets go. Speed is the mean vertex speed within
12 cm of the hand, in mm/s, averaged over the runs, as `61d6d4e` → `6120c72`. Both ran on Cloth `6341042`,
M1 Pro, Chrome, size S.

| Pinch, still form | Runs | 1-2 s | 2-4.5 s | 5-6.5 s |
| --- | --- | --- | --- | --- |
| Chiffon slip, form | 9 / 9 | 98 → 83 | 110 → 30 | 103 → 1 |
| Chiffon slip, hanger | 8 / 3 | 80 → 0 | 43 → 0 | 41 → 0 |
| Satin maxi, form | 6 / 3 | 119 → 175 | 92 → 33 | 70 → 1 |
| Satin maxi, hanger | 6 / 3 | 93 → 1 | 55 → 1 | 44 → 1 |
| Satin slip, form | 6 / 3 | 42 → 0 | 30 → 0 | 22 → 0 |
| Satin slip, hanger | 6 / 3 | 100 → 47 | 59 → 0 | 50 → 0 |

- **Held cloth goes still** (under 15 mm/s) within 2 s in 21 of 24 pulls, against 1 of 41 on `61d6d4e` and 37
  of 41 on `c8fcd75`. Two more take 2.2 and 2.7 s, and one chiffon slip trembled until 5.1 s.
- **Accepted:** a satin maxi on the form can shake harder than before in its second second.
- **Accepted:** in the breeze, the cloth around the hand freezes within about 0.2 s, while it kept swaying on
  `61d6d4e` (measured on `c8fcd75`).
- **Satin doesn't clearly poke through itself.** In frames rated shuffled and without labels, it did
  slightly in 2 of 12 pulls, against 0 of 12 on `61d6d4e` (on `c8fcd75`, 2 of 24 against 3 of 24).
- **Held while the mannequin sways, sleeves stay on.** On `c8fcd75` the sleeping cloth stayed with the hand
  while the body turned, and arms went through their sleeves. Each hold lasts 6.5 s; the worst edge is 3 s
  after letting go:

  | Pull, mannequin on Sway | Runs each | Runs that lose a sleeve: `61d6d4e`, `c8fcd75`, `6120c72` | Worst edge after: the same |
  | --- | --- | --- | --- |
  | Hoodie, by its hem | 3 | 0, 3, 0 | 1.5, 4.7-4.9, 1.5 |
  | T-shirt, by its hem | 3 | 0, 3, 0 | 1.3-2.3, 2.8-4.6, 2.0-2.8 |
  | Shirt, by its hem | 3 | 0, 1, 0 | 1.2, 5.5-5.7, 1.2-1.3 |
  | Shirt, by its back | 4 | 0, 4, 0 | 4.0-4.8, 4.5-4.6, 3.1-3.6 |

  The shirt's back pull takes off the sleeve next to the hand on every version; the count is the other
  sleeve. The T-shirt is often still twisted 3 s after letting go, on `61d6d4e` too.
- **Also held:** the skirt, the jeans and a satin maxi on Sway, and the T-shirt, hoodie and shirt on Walk, two
  runs each, look and measure as on `61d6d4e`. The jeans, pulled at the thigh, stretch an edge to 11 times
  its length while held, on both.
- **The walking tee**, three runs on each version in turn: worst edge walking 1.47-1.49, against 1.37-1.48, and
  no crossing, against at most 29 for a moment. Veil ran every substep each frame asked for: 5-6 at 120 fps,
  and 15-19 in each run's one long frame (23-31 ms). The 1.81 measured earlier on `c8fcd75` didn't come back.
- **Measured on `c8fcd75` only:** the XL cotton tee on the hanger (at most 20 crossings 4 s in, 15 runs), jeans
  walking on the legs form (worst edge 1.43-1.47, against 1.42-1.52) and a shirt pulled three times.

`motion` now holds a hoodie by its hem for a whole sway. It fails on `c8fcd75`, where an edge reaches 20-22
times its length and stays above 3, and passes on `61d6d4e` and `6120c72` (at most 6.2, then 1.5).

The full Veil e2e passed: 104 tests.

### Colliders that turn about their own axis (Jan 1, 2027)

A capsule's two ends don't show a turn about its own axis, so to Veil arms and legs on a turning form stood
still at their surface. Now each posed capsule tells Veil how far it turned. How far the cloth lags the
form over 7 s of Sway, in degrees, as root mean square and (most); three runs each on Cloth `6341042`, Veil
`6120c72`, M1 Pro, Chrome:

| Sleeve or leg | Without | With |
| --- | --- | --- |
| Shirt's left sleeve, mannequin | 42.9-43.7 (95-100) | 5.5-7.3 (10-13) |
| Shirt's right sleeve | 13.3-14.1 (23-26) | 3.5-3.8 (6-7) |
| Hoodie's sleeves, mannequin | 7.4-8.1 (12-14) | 4.7-5.4 (10-12) |
| T-shirt's left sleeve, mannequin | 6.6-7.8 (16-19) | 4.9-5.4 (11-12) |
| T-shirt's right sleeve | 10.7-11.8 (19-21) | 11.2-12.0 (21-22) |
| Jeans' shins, legs form | 3.8-5.2 (11-15) | 2.8-4.5 (9-12) |

The T-shirt's worst edge goes from 1.47-1.51 to 1.30-1.36. Its loose sleeves never turn faster than without it
(40-60 against 54-78 degrees a second, on Veil `8da6d80`). In the frames the shirt's placket and collar stay at
the front through the turn, where they used to drift to one side. The fps are the same. The hoodie, the
T-shirt and the shirt keep their sleeves when held on Sway, as without it (one run of each pull).

The full Veil e2e passed: 104 tests.

### The stand's pole (Dec 30, 2026)

The pole was only drawn, so the breeze blew the front of a skirt back through it, at the default
strength too. Now it is a collider. Share of frames in which the pole's axis goes through the cloth,
before and after; one run each of 7 s, M1 Pro, Chrome, Veil `61d6d4e`:

| Scene | Veil | Veil, turning (Sway) | Jolt | NeDO |
| --- | --- | --- | --- | --- |
| Satin slip, default breeze | 55% → 0 | 36% → 0 | 0 → 0 | 2% → 0 |
| Satin slip, strongest breeze | 83% → 0 | 71% → 0 | 2% → 0 | 62% → 0 |
| Chiffon maxi, default breeze | 84% → 0 | 72% → 0 | 28% → 0 | 74% → 98% |
| Chiffon maxi, strongest breeze | 93% → 0 | 95% → 0 | 38% → 0 | 78% → 100% |

The median was 120 fps in every scene, before and after, and the frame-to-frame jitter of the skirt
and the worst edges stayed about the same (Jolt's satin slip in the strongest breeze went from 1.53
to 1.61). In the frames looked at on Veil and Jolt the skirt rests on the pole or slides off it.
On NeDO the maxi's hem got past the pole and stayed caught there, so NeDO went without it for a day.

That collider, 25 mm in radius, was too narrow: the satin maxi still showed the pole on Veil (Dec 31,
2026), because its front hem has vertices 55 mm apart and the pole went between them. Chiffon has a
finer mesh on Veil, which is why the table above missed it. The collider is now 43 mm and every engine
gets it. From page load on, with the opening, default breeze, one run each of 9 s: the share of frames
with the pole's axis through the cloth, and in brackets those where any of the pole's surface shows.
Satin / chiffon:

| Style | Veil, 25 mm | Veil, now | NeDO, no pole | NeDO, now |
| --- | --- | --- | --- | --- |
| Slip | 0 / 0 | 0 / 0 | 24% (36%) / 17% (28%) | 0 / 0 |
| Long V | 0 / 0 | 0 / 0 | 52% (63%) / 77% (79%) | 0 / 0 |
| Babydoll | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Maxi | 32% (51%) / 0 | 0 / 0 | 73% (77%) / 34% (39%) | 0 / 0 |
| Chemise | 0 / 0 | 0 / 0 | 2% (4%) / 0 | 0 / 0 |
| Tank | 0 / 0 | 0 / 0 | 0 (12%) / 33% (43%) | 0 / 0 |
| Maxi, size XL | 40% (49%) / - | 0 / - | - | - |

Jolt is at 0 in every style and both fabrics, and so is the maxi in the strongest breeze, standing and
turning, on every engine (Veil's chiffon maxi turning is the table above and `motion`). On the maxi,
the skirt rests on the pole or slides past it in the frames looked at.

The satin maxi showed it on phone and desktop alike, embedded or not, with and without the opening (25-44%
of frames in seven of eight runs, 16% in the other). Veil stayed at 120 fps; NeDO's median was 102-120
with the pole and 104-120 without. The skirt garment has no pole: it is on the legs form, and its hem
stays 44 cm up, far above the 9 cm rods. The Veil column was measured at 42 mm, a hair under the final
43; the unit test asked for the last millimeter.

### The mannequin (Dec 31, 2026)

A whole-body mannequin, a third choice in "Shown on" (`?display=mannequin`), wearing nightgowns,
the skirt and the jeans: 48 capsules. Veil `61d6d4e`, M1 Pro, Chrome, size S, `motion` spec; depth
is the deepest vertex inside a capsule, worst edge is length over rest length, read five times a
second; fps is the panel's with nothing being read back. Garments are built around arms held 35
degrees out; the arms then come down to 20, and the first column is measured while they do.

| Garment | Arms coming down | Standing | Sway | Walk | At rest again | fps standing / sway / walk |
| --- | --- | --- | --- | --- | --- | --- |
| Slip (satin) | 0 mm, 1.07×, 0 crossings | 0 mm, 1.07×, 0 | 0 mm, 1.19×, 0 | 0 mm, 1.10×, 0 | 0 mm, 1.07×, 0 | 120 / 116 / 108 |
| Babydoll (satin) | 0 mm, 1.17×, 0 | 0 mm, 1.17×, 0 | 0 mm, 1.22×, 0 | 0 mm, 1.22×, 0 | 0 mm, 1.17×, 0 | 120 / 114 / 110 |
| Skirt (satin) | 0 mm, 1.12×, 0 | 0 mm, 1.12×, 0 | 0 mm, 1.14×, 0 | 0 mm, 1.13×, 0 | 0 mm, 1.09×, 0 | 120 / 114 / 106 |
| Jeans | 0 mm, 1.18×, 0 | 0 mm, 1.18×, 0 | 0 mm, 1.21×, 0 | 0 mm, 1.46×, 0 | 0 mm, 1.14×, 0 | 120 / 118 / 108 |

Tops, with their sleeves on its arms (the arms come down less under them; the robe's row is the
slip under it, standing and swaying only):

| Garment | Arms coming down | Standing | Sway | Walk | At rest again | fps standing / sway / walk |
| --- | --- | --- | --- | --- | --- | --- |
| T-shirt (jersey), arms to 20° | 0 mm, 1.23×, 0 crossings | 0 mm, 1.23×, 0 | 0 mm, 1.26×, 0 | 0 mm, 1.32×, 0 | 0 mm, 1.13×, 0 | 120 / 110 / 106 |
| Hoodie (fleece) | 0 mm, 1.54×, 0 | 0 mm, 1.52×, 0 | 0 mm, 1.52×, 2 | 0 mm, 1.53×, 0 | 0 mm, 1.38×, 0 | 120 / 116 / 110 |
| Shirt (cotton), arms to 20° | 0 mm, 1.20×, 5 | 0 mm, 1.19×, 0 | 0 mm, 1.23×, 4 | 0 mm, 1.26×, 5 | 0 mm, 1.18×, 5 | 120 / 118 / 110 |
| Robe over the slip | 0 mm, 1.09×, 0 | 0 mm, 1.09×, 0 | 0 mm, 1.18×, 0 | - | - | 120 / 112 / - |

Also checked on Veil: Reset puts the arms back out and the cloth as built, and they come down
again (0 mm, under 1.6×); Save photo downloads; the fit map stays on the mannequin; an embed
shows it walking. Frames from the front, the side and the back, standing, swaying and walking,
were looked at (`test-report/mannequin/`): it reads as a shop mannequin standing at ease; walking,
one foot is always flat on the floor and it bobs a little. Seen: the babydoll's sides hang
behind the lowered arms; the jeans' hems stack on the feet while walking (1.46× at the worst
edge).

On Jolt and NeDO, one garment of each cut (same spec, same machine, with other sessions using the
GPU at the time, so the frame rates are a floor; fps is with nothing being read back):

| Engine, garment | Arms coming down | Standing | Sway | Walk | At rest again | fps sway / walk |
| --- | --- | --- | --- | --- | --- | --- |
| Jolt, slip | 0 mm, 1.12×, 0 crossings | 0 mm, 1.12×, 0 | 0 mm, 1.39×, 0 | 0 mm, 1.16×, 0 | 0 mm, 1.11×, 0 | 71 / 70 |
| Jolt, skirt | 0 mm, 1.19×, 25 | 0 mm, 1.18×, 25 | 0 mm, 1.30×, 25 | 0 mm, 1.35×, 113 | 0 mm, 1.22×, 10 | 62 / 60 |
| Jolt, jeans | 0 mm, 1.31×, 0 | 0 mm, 1.30×, 0 | 0 mm, 1.41×, 0 | 10.8 mm, 1.42×, 0 | 0 mm, 1.25×, 0 | 67 / 65 |
| Jolt, T-shirt | 0 mm, 1.55×, 119 | 0 mm, 1.55×, 109 | 0 mm, 1.57×, 119 | 0 mm, 1.44×, 84 | 0 mm, 1.44×, 66 | 79 / 76 |
| NeDO, slip | 0 mm, 1.11×, 0 | 0 mm, 1.11×, 0 | 0 mm, 1.28×, 0 | 0 mm, 1.20×, 0 | 0 mm, 1.11×, 0 | 94 / 110 |
| NeDO, skirt | 0 mm, 1.03×, 0 | 0 mm, 1.03×, 0 | 0 mm, 1.12×, 0 | 0 mm, 1.08×, 0 | 0 mm, 1.04×, 0 | 45 / 60 |
| NeDO, jeans | 0 mm, 1.03×, 0 | 0 mm, 1.03×, 0 | 0 mm, 1.09×, 0 | 0 mm, 1.57×, 0 | 0 mm, 1.03×, 0 | 79 / 44 |
| NeDO, T-shirt | 0 mm, 1.04×, 0 | 0 mm, 1.04×, 0 | 0 mm, 1.11×, 0 | 0 mm, 1.07×, 0 | 0 mm, 1.03×, 0 | 46 / 83 |

Both hold up, so the mannequin is offered on every engine. Seen in the frames: on Jolt the skirt
and the tee cross themselves (its self-collision is an edge thick) and the jeans dip up to 11 mm
into a leg mid-stride; on NeDO the mannequin's shoulders show through the tee's shoulder seams
and the skirt bunches at the front while walking. The babydoll, the hoodie, the shirt and the robe
were not measured on Jolt or NeDO.

#### Its figure: one skin, a curved torso, a stance and sloping shoulders (Jan 1, 2027)

The mannequin has 52 capsules since its shoulders slope, stands at ease and curves from the side.
Every garment measured again on Veil `61d6d4e` with the same spec, three runs each (M1 Pro, Chrome,
size S); ranges are over the runs, crossings are the most in any. The tables above are from
before.

| Garment | Arms coming down, standing | Sway | Walk (back and side) | At rest again |
| --- | --- | --- | --- | --- |
| Slip (satin) | 0 mm, 1.07-1.08×, 0 crossings | 0 mm, 1.17-1.18×, 0 | 0 mm, 1.10-1.11×, 0 | 0 mm, 1.07-1.08×, 0 |
| Babydoll (satin) | 0 mm, 1.19×, 0 | 0 mm, 1.22-1.23×, 0 | 0 mm, 1.21-1.23×, 0 | 0 mm, 1.16-1.21×, 0 |
| Skirt (satin) | 0 mm, 1.09-1.11×, 0 | 0 mm, 1.11×, 0 | 0 mm, 1.12-1.13×, 0 | 0 mm, 1.10×, 0 |
| Jeans | 0 mm, 1.16-1.18×, 0 | 0 mm, 1.22×, 0 | 0 mm, 1.44-1.49×, 0 | 0 mm, 1.19-1.21×, 0 |
| T-shirt (jersey) | 0 mm, 1.23-1.25×, 0 | 0 mm, 1.37-1.47×, 0 | 0 mm, 1.46-1.50×, 3 | 0 mm, 1.42-1.45×, 0 |
| Hoodie (fleece) | 0 mm, 1.49-1.53×, 5 | 0 mm, 1.55-1.58×, 16 | 0 mm, 1.51-1.54×, 31 | 0 mm, 1.47-1.51×, 10 |
| Shirt (cotton) | 0 mm, 1.21-1.22×, 0 | 0 mm, 1.23-1.24×, 2 | 0 mm, 1.45-1.46×, 19 | 0 mm, 1.37-1.42×, 0 |
| Robe over the slip (the slip's) | 0 mm, 1.11-1.13×, 0 | 0 mm, 1.16×, 0 | - | - |

It stays at the display's 120 fps standing, swaying and walking (114 once, the shirt walking). The
hoodie crosses itself more while walking than it did (31 edges at most, against 9); nothing of it shows
in the frames.

The tee's spec is not steady since its shoulders were recut (#176): walking, it catches on itself in
some runs, and then rests with up to 22 crossing edges (the limit is 10) or stretched to 1.84×.
Repeated six times each, it failed 2 of 6 with the old figure, 1 of 6 with the curved torso and 0 of
6 with all of it. No limit was changed.

One run each on Jolt and NeDO:

| Engine, garment | Standing | Sway | Walk (back and side) | fps sway / walk |
| --- | --- | --- | --- | --- |
| Jolt, slip | 0 mm, 1.14×, 0 crossings | 0 mm, 1.38×, 0 | 0 mm, 1.31×, 0 | 120 / 120 |
| Jolt, skirt | 0 mm, 1.18×, 0 | 0 mm, 1.19×, 0 | 0 mm, 1.28×, 0 | 120 / 120 |
| Jolt, jeans | 0 mm, 1.25×, 0 | 0 mm, 1.29×, 0 | 11.0 mm, 1.41×, 3 | 120 / 120 |
| Jolt, T-shirt | 0 mm, 1.26×, 126 | 0 mm, 1.38×, 127 | 0 mm, 1.30×, 56 | 120 / 120 |
| NeDO, slip | 0 mm, 1.11×, 0 | 0 mm, 1.24×, 0 | 0 mm, 1.21×, 0 | 98 / 107 |
| NeDO, skirt | 0 mm, 1.03×, 0 | 0 mm, 1.10×, 0 | 0 mm, 1.09×, 0 | 43 / 80 |
| NeDO, jeans | 0 mm, 1.03×, 0 | 0 mm, 1.06×, 0 | 0 mm, 1.37×, 0 | 79 / 54 |
| NeDO, T-shirt | 0 mm, 1.06×, 0 | 0 mm, 1.13×, 0 | 0 mm, 1.09×, 0 | 39 / 94 |

Frames of every garment from the front, the side and the back, swaying and walking, were looked at:
straps, necklines, the shirt's collar and the hood lie on the slope.

By hand (Jan 1, 2027, `a6623fc`, Veil, M1 Pro):

- **A clip of it walking**, in the T-shirt, the slip and the jeans: each downloads as an H.264 MP4 of 8.0 s,
  241 frames at 720 x 900 (pixel ratio 1). In eight frames of each around the turn, the whole figure is in
  the picture, head to feet. The first and last frames match at 39, 40 and 31 dB PSNR, against 17-18 dB
  for frames half a clip apart.
- **Dark theme**: the T-shirt, and the slip in ivory and in midnight, front and back. The figure stands out
  from the backdrop; the midnight slip is nearly as dark as it.
- **An emulated phone (Pixel 7) in Spanish**: the folded sheet, the five tabs and the walk. The figure is
  framed whole above the open sheet, and nothing scrolls sideways. In the Color tab the picked color's name
  ran under the first swatch; on phones the row now leaves it to the subtitle, which has it already.

## By hand, in a real browser

- **Chrome on the M1 Pro**: every screen was screenshotted and looked at: light and dark, English
  and Spanish, desktop panel, emulated phone sheet (folded and open), credits and about dialogs,
  loading pill, drag hint, garment dissolve, lace close up, dress form and hanger on both engines.
  Later: every new style (maxi, chemise), fabric (lace trim, chiffon) and color, the breeze as
  frame sequences on both engines and displays, and a saved photo. Then the prints (polka dots,
  gingham) on light and dark colors, custom colors, the share row in both languages, and recorded
  clips: frames pulled with ffmpeg at several angles on the dress form, the hanger and in compare
  mode, to check the turning studio (backdrop behind the garment at every angle, the hanger arm
  always into the wall).
- **Clips**: NeDO on WebGPU records H.264 MP4 at 1080 × 1350, 30 fps, 7.9 s; the WebGL 2 fallback
  (Jolt, pixel ratio 1) records 720 × 900. Recording doesn't cost frame rate (hanger, pixel ratio 2:
  61 fps idle, 65 while recording, within the run-to-run spread).
- **Settling**: NeDO's cloth used to keep swinging at 3–8 cm/s mean vertex speed; with air drag 1.0
  it calms to 1–2 cm/s (Jolt: 0.2–0.5). Measurements in docs/engines.md.
- **Prints and shadows**: dots, gingham, floral and lace compared with the previous build on the
  hanger slip, the maxi on the form and XS: cells are square now; the shadow speckles away with
  the garment during a switch. Compare at 1400 × 900 resized to 420 × 900: both garments still
  fit. Contrast of the text tokens computed against the panel over the backdrop.
- **Leopard print**: looked at zoomed in on champagne, midnight and blush satin on the form and wine
  chiffon on the Jolt hanger; no rosette is cut off at a cell edge. NeDO on the form at pixel ratio
  2: 85–87 fps with leopard, 87–89 with the floral (within the spread; chiffon with leopard 74).
- **Velvet**: wine, midnight, champagne with leopard, and the fit map on the form; dusty blue and
  midnight maxi on the NeDO hanger; sage babydoll on Jolt. NeDO's maxi in velvet on the hanger:
  mean edge stretch 1.003–1.009, worst edge 1.39–1.81 over six runs (satin's maxi: 1.35–1.57). At
  a density of 0.17 the worst was 1.95, so velvet stays at cotton's 0.14. NeDO on the form at pixel ratio 2: 100–112 fps in velvet, 86–87 in satin.
- **The tee** (1,654 vertices in XS): ivory, wine, midnight, sage and dusty blue, plain, stripes,
  dots and gingham, XS, S, XL and XL on a 107-60-84 try-on form, desktop and phone, English and
  es-AR, on Jolt and NeDO: on the M1 Pro both at 120 fps (pixel ratio 1; NeDO 97 in phone
  emulation), on the Linux desktop Jolt at 60 and NeDO at 2–6 fps. Both
  read as a relaxed crew-neck tee: the body hangs from the shoulders, the sleeves follow the arms,
  stripes keep their width from the body onto the sleeves. Physics e2e for the tee, both engines:
  penetration 0.0 mm, mean edge stretch 0.98–1.01, still on the shoulders after settling.
- **Tee polish** (softer jersey, a little waist shaping and hem flare, arms rounded at the wrists):
  compared side by side with the first tee on the Mac, NeDO stripes and wine, Jolt gingham, plus
  dots on the phone in es-AR and XL on a 107-60-84 try-on form. The tee settles onto the shoulders
  and bust, its sleeves fold onto the arms and its hem waves a little; it still forms few deep
  folds. Physics e2e: penetration 0.0 mm, mean stretch 0.995–1.002, NeDO's worst edge 1.04–1.10
  (it was up to 1.17).
- **The hoodie** (2,428 vertices in S; long sleeves, a hood lying on the back, fleece or jersey):
  ivory, sage, wine, dusty blue and a custom terracotta, plain and stripes, XS, S, M and XL, front,
  side and back, desktop and phone in es-AR, on both engines. On NeDO the hood lies on the back
  with its seam down the middle from the first try. On Jolt it first lay as a wide collar bunched in
  the middle; with fleece stiffer to bend (0.8) it lies as one rounded hood too. Physics e2e: NeDO
  penetration 0.0 mm and worst edge 1.06–1.07; Jolt 0.0–0.7 mm and 1.49–1.75. Frame rate on the M1
  Pro at pixel ratio 2: NeDO 79–88 fps (the tee 85–94, the slip 96), Jolt 120 with a 3.9 ms step
  (the tee 2.7–3.0, the slip 3.0); phone emulation (Pixel 7, ratio 2): both 120.
- **Hoodie polish** (rib bands, the hood lying back, a closer neckline): before and after side by side,
  front and back, both engines; stripes on both; jersey on the phone in es-AR. The cuffs and the
  waistband read as ribbed and gather the cloth; from the front the hood frames the neck in a V
  instead of standing around it. The cream "slits" at the shoulders were the form's shoulders seen
  under the hood's lifted edge through a wide neckline (no gap in the mesh; 4 triangles also cut
  13 mm into the neck at rest), now mostly gone. Physics e2e: penetration 0.0 mm on both engines,
  worst edge 1.05–1.06 (NeDO) and 1.28–1.76 (Jolt).
- **The shirt** (2,354 vertices in S; collar, placket and buttons, long sleeves with cuffs, a
  shirttail hem; cotton, satin or chiffon; plain, stripes or gingham): ivory, dusty blue, wine,
  terracotta, green and cobalt; front, side and back; desktop and phone in en and es-AR, on both
  engines. It reads as a shirt on both. The collar's points first met below the throat and hung
  like a cravat; turned to their own sides they frame the top button. From the side the points
  stood off the chest and, on Jolt, the back of the collar stood out like a shelf; since Dec 13
  the collar is laid on the shirt (see the collar note below). Stripes run down the sleeves and the set-in sleeve shows
  its seam at the shoulder, as a real shirt's does. Physics e2e: penetration 0.0 mm on both
  engines, worst edge 1.05–1.09 (NeDO) and 1.13–1.20 (Jolt). Frame rate on the M1 Pro at pixel
  ratio 2: NeDO 81–89 fps (the tee 92), Jolt 120 with a 3.7 ms step.
- **The legs form** (for jeans; checked before any garment used it, with the nightgown hung out of
  sight): front, side and back, XS and XL, desktop and phone (es-AR). The first version's thighs
  started below the hips as flat-topped tubes wider than the pelvis there; they now start inside
  the pelvis and the hip flows into the thigh. From the side the pelvis still rounds under onto a
  slimmer thigh, a small ledge that trousers cover.
- **The jeans** (about 2,200 vertices; straight leg, mid rise, a pinned and stiffer waistband;
  denim, plain or striped; indigo, black, light wash and white): front, side and back on both
  engines, desktop and phone in en and es-AR, XS and XL, a 100-80-112 try-on (recommends XL),
  compare engines, the fit map (snug at the band, loose down the legs) and a close-up of the twill.
  They read as jeans on both engines; Jolt's sit a little fuller over the seat. The break (Dec 13):
  the hems now rest on the base and stack into soft diagonal folds on both engines (NeDO's a little
  crisper), instead of standing straight 5 cm above it; no penetration, no edge through the cloth,
  worst edge 1.03–1.04 on NeDO and 1.26–1.34 on Jolt, same vertex count (2,287 in S). First version's
  findings, fixed:
  - topstitching too bold;
  - a stray line across the front where the fly's distance flipped sign;
  - twill showing in hard-edged triangles (faded by `fwidth`, now by distance and facing);
  - stripes fading to grey across the first leg row (the legs measured `around` on their own,
    now they keep the seat's).

  Stripes still run denser down the inner leg. Physics e2e: penetration 0.0 mm and no crossing
  edges on both engines, worst edge 1.03–1.04 (NeDO) and 1.13–1.24 (Jolt). Frame rate on the M1 Pro
  at pixel ratio 2: NeDO 79 fps (the shirt 80 in the same run), Jolt 120 with a 3.7 ms step.
- **NeDO with the WebKit shader patch** runs in Chrome (the patch applies in every browser), and
  the physics e2e passes with it. Playwright's WebKit has no WebGPU, so it is not tested in WebKit.
- **The live site** (https://ezequielwajs.com/cloth/) gets redeployed from `main` after each merge.
  Smoke e2e runs against `main` locally after each merge.

## Known visual gaps

- **Chiffon's far layers.** Where layers overlap only the nearest one is lit, so the folds and the
  print of the garment's far side don't show through the near side; they only make it denser.
- **Lace's folds** still blend in triangle order. Its pattern hides it.

## Not verified yet

- **Plain http.** Pages answers on `http://` too, without redirecting. Browsers only offer WebGPU
  on secure pages, so over http NeDO is unavailable and the demo starts on Jolt. Fix: turn on
  "Enforce HTTPS" in the repo's Pages settings (an owner action).

- **Real phones** (iPhone Safari 26, Android Chrome). The phone layout and touch handling were only
  tested in desktop Chrome's emulation. On a real phone, check:
  - fps and whether the resolution steps down;
  - that the sheet's swipe doesn't fight the browser's own gestures;
  - the safe areas.
- **Safari and Firefox on desktop.** Safari 26 has WebGPU and should run NeDO once the WebKit
  shader patch works (docs/engines.md); NeDO used to fall back to Jolt on iPhone. Firefox's WebGPU
  status varies by platform, and without it the demo falls back to Jolt.
- **A Windows GPU.** Linux was tried (see Frame rate): NeDO there is limited by Chrome.
- **Screen readers.** The controls use native buttons, radios and `aria-pressed`, and e2e finds
  them by role and label, but no one has listened to them with VoiceOver or NVDA.

### The skirt (Dec 30)

About 2,500 vertices. Read once per fabric, 10 s after load, at pixel ratio 2 on the M1 Pro, with
other work running on the machine (NeDO's fps is likely lower for it):

| Engine | Speed at rest (cm/s) | Crossing edges | Worst edge | fps |
| --- | --- | --- | --- | --- |
| Veil | 0.4-0.9 | 0, jersey 1 | 1.12, jersey 1.22 | 119-120 |
| NeDO | 0.03-0.2 | 0 | 1.05 | 56-77 |
| Jolt | 0.3-1.0 | 0, satin 6, velvet 15, jersey 17 | 1.21 | 120 |

Looked at from the front, the side and the back in satin, cotton, chiffon, velvet and jersey: broad
folds from the hips to the hem on all three. Veil flares the most, NeDO hangs narrower. Known flaws:
Jolt's fold edges are slightly scalloped. (Chiffon also showed stepped bands where its folds overlap;
fixed the same day, below.)

### The tops' shoulders (Dec 31)

Before, the tee's shoulder had a square step where the sleeve began, the necklines of all three tops
were jagged and broke beside the neck, and the form showed through the shoulder seams as small specks.
Why, and how the shoulder is built now: architecture.md, "The tee". Size S, each garment's own fabric,
7 s after load (M1 Pro, pixel ratio 2, other work on the machine). Three runs each of `main`
(`1f78e58`) and the new shoulders where a range or three numbers are given, one run each elsewhere:

| | Settled crossings, before → after | Worst edge, before → after |
| --- | --- | --- |
| Veil, tee, form | 0, 0, 0 → 0, 0, 0 | 1.15-1.17 → 1.16-1.18 |
| Veil, tee, mannequin | 0, 0, 0 → 0, 0, 0 | 1.19-1.21 → 1.19-1.20 |
| Veil, tee, hanger | 0 → 0 | 1.15 → 1.13 |
| Veil, fitted tee, form | 0, 0, 0 → 0, 0, 0 | 1.11-1.12 → 1.34-1.35 |
| Veil, fitted tee, mannequin | 0 → 0 | 1.14 → 1.14 |
| Veil, shirt, form | 6, 6, 6 → 0, 0, 0 | 1.20 → 1.15 |
| Veil, shirt, hanger | 0 → 0 | 1.14 → 1.16 |
| Veil, shirt, mannequin | 0 → 0 | 1.18 → 1.17 |
| Veil, hoodie, form | 11, 13, 4 → 10, 8, 4 | 1.45-1.48 → 1.29-1.33 |
| Veil, hoodie, hanger | 6 → 0 | 1.57 → 1.36 |
| Veil, hoodie, mannequin | 2, 0, 2 → 6, 6, 6 | 1.28 → 1.38-1.39 |
| NeDO, tee, form | 0 → 0 | 1.06 → 1.07 |
| NeDO, shirt, form | 8 → 0 | 1.05 → 1.06 |
| Jolt, tee, form | 142-145 → 140-145 | 1.24 → 1.20 |
| Jolt, tee, hanger | 19 → 0 | 1.15 → 1.16 |
| Jolt, shirt, form | 12 → 7 | 1.12 → 1.18 |

Frames stay at 120 fps or more, and at 110 with the mannequin walking in the tee (108-110 before).
Looked at from the front, the side and the back in every row: the steps and the specks are gone, and
the necklines run round. Two rows got worse: the
fitted tee on the form, where the worst edge is a 9 mm one beside the neck, and the hoodie on the
mannequin, at the hood's root. Neither shows. Flaws: the shoulder still ends in a visible corner on the form; on Jolt the
back neckline dips to a point in the middle, as before; NeDO's shirt keeps a faint speck under the
collar at the back; the shirt in size M still starts on the mannequin with about 20 collar crossings
(18 before). Only size S was looked at; the other sizes are covered by the unit tests.

### The hood as a pouch (Dec 31)

Before, seen from behind, the hood lay open with its lining showing, pointed corners and a square
bottom. Now it is built as the pouch a pushed-back hood is (architecture.md, "The hoodie"). In fleece
and size S, 8 s after load (M1 Pro, pixel ratio 2, other work on the machine), three runs each of
`main` (`6a602b1`) and the new hood:

| | Settled crossings, before → after | Worst edge, before → after | fps |
| --- | --- | --- | --- |
| Veil, form | 4, 12, 9 → 6, 2, 4 | 1.39-1.43 → 1.45-1.49 | 120 → 120 |
| Veil, hanger | 5, 4, 12 → 15, 2, 6 | 1.26-1.36 → 1.35-1.47 | 120 → 120 |
| Veil, mannequin | 0, 0, 0 → 2, 0, 0 | 1.48-1.53 → 1.27-1.35 | 120 → 120 |
| Veil, mannequin walking | 0, 0, 0 → 0, 0, 0 | 1.45-1.53 → 1.27-1.32 | 108-109 → 104-109 |
| Jolt, form | 22, 0, 24 → 88, 88, 77 | 1.16 → 1.15 | 120 → 120 |
| Jolt, hanger | 61, 61, 61 → 60, 60, 60 | 1.26 → 1.20 | 120 → 120 |

NeDO (one run each) has none on the form or the hanger, before and after. Looked at from the back, the
side and the front on the form and the hanger with the three engines, and on the mannequin with Veil,
in stripes too: from behind it reads as a hood everywhere, and from the front it frames the neck.
Flaws: Jolt's form has more crossings, under the hood, where they don't show; on the hanger the
hood's front corners stand up in points, and Veil's hangs a little to one side.

### The hood's seam (Dec 30)

The hoodie was built passing through itself: 124-146 hood crossings on the form (the hood started
inside the back panel) and 26-34 on the hanger (its first row, at the neckline). Now it is built with
none. At rest, in fleece and size S, 19 s after load (M1 Pro, pixel ratio 2, one run each, other work on the
machine):

| | Hood crossings, before → after | Worst edge | fps |
| --- | --- | --- | --- |
| Veil, form | 77 → 4 | 1.17 → 1.41 | 121 → 107 |
| Veil, hanger | 39 → 5 | 1.17 → 1.33 | 100 → 77 |
| NeDO, form | 128 → 0 | 1.06 → 1.07 | 70 → 60 |
| NeDO, hanger | 20 → 0 | 1.05 → 1.05 | 80 → 73 |
| Jolt, form | 157 → 12 | 1.17 → 1.16 | 120 → 120 |
| Jolt, hanger | 30 → 60 | 1.17 → 1.25 | 120 → 120 |

From the front the hood now frames the neck on all three engines; before, it hardly showed. From behind
it lies more open, with a square, winged bottom on Veil and NeDO, and stands higher on Jolt. A
narrower crown and a narrower face opening were tried (four builds, Veil and Jolt) and didn't
improve that. Jolt's hanger got worse, not better: its self-collision works vertex against vertex.

### Chiffon without bands (Dec 30)

Before and after side by side on Veil, at pixel ratio 2 on the M1 Pro: the skirt, the slip on the form
and the maxi on the hanger, from the front and the side. The stepped bands and the dark dashes in sharp
folds are gone, folds read denser and smooth, and lace and lace trim look as before. Two versions were
dropped on the way: a depth bias left dark specks along edge-on folds, and lace drawn this way lost its
pattern where layers overlap. Frame rates didn't change (frames counted over 2 s, 7 s after load):

| Chiffon on Veil | Before (fps) | After (fps) |
| --- | --- | --- |
| Skirt | 112 | 115 |
| Slip, form | 121 | 120 |
| Maxi, hanger | 120 | 120 |

### Finer chiffon on Veil (Dec 30)

M1 Pro, Chrome, pixel ratio 2, other work running. fps (GPU ms), still / in the breeze; each figure is
one 2.5 s reading, and where a setup ran twice both are given. The same setup's GPU time varied
between 2.0 and 3.6 ms from run to run, so only the large differences mean anything.

| Mesh | Maxi, hanger | Skirt |
| --- | --- | --- |
| 1× (2,332 / 2,520 vertices) | 120 (2.4-3.1) / 120 (2.5-2.8) | 120 (2.4-3.6) / 120 (2.6-4.0) |
| 1.25× | 119-120 (4.3-5.1) / 120 (4.7-5.2) | 118 (6.6) / 100 (4.4) |
| **1.35×** (4,132 / 4,484) | 120 (5.4-5.6) / 102-120 (3.6-4.4) | 118 (4.1) / 108 (5.8) |
| 1.5× | 78-95 (8.6-8.7) / 79 (6.5-7.8) | 75 (4.7) / 87 (5.1) |
| 2× (9,210 / 9,632) | 24 (38) / 23 (40) | 23 (40) / 24 (40) |

No crossing edges at 1.35×, and the worst edge is 1.12-1.15. The maxi hangs and blows in soft folds
where it was broad flat panels. Not measured on a phone.

### A form that moves (Dec 30)

`e2e/motion.e2e.ts`, Veil, NeDO and Jolt, the satin skirt on the legs form: the form turns (Sway), the
pins stay within 5 mm of their place on it, nothing goes into the form, and 7 s after it stops the
cloth is at rest. Numbers per engine and speed: docs/engines.md, "How fast each engine can turn".
Mid-turn screenshots looked at on all three: the form and the skirt turned together, the skirt flared on
Veil and NeDO and wound into deep folds on Jolt, nothing through the legs. Also checked: the button from the
keyboard and on the phone sheet, the hanger bringing the form, the fit map and Sway turning each
other off, Reset on a turned form, a `?motion=` link under reduced motion, Spanish.

Not verified: the motion on a real phone; comparing engines, sizes or fabrics while the forms move
(covered by unit tests of `Showcase` only); a clip recorded while the form moves.

### A form that walks (Dec 30)

`e2e/motion.e2e.ts`, Veil, NeDO and Jolt, the satin skirt on the legs form: the form walks (Walk),
seen from the front and from the side, nothing goes into the form, no edge over 2.2 times its
length, it stands straight again when stopped and the cloth comes to rest. The jeans the same way
in the sweep. Numbers: docs/engines.md, "How fast each engine can walk". Mid-stride screenshots
looked at from the front and the side, skirt and jeans: thighs and shins in one piece at hip and
knee, the legs striding inside the skirt, the jeans' legs following theirs, the form hanging from
its rod with the ankle rods gone. Unit tests cover the geometry: joints stay closed, bones move
rigidly, neighbouring capsules keep sharing their ends through the walk, the knees never come
closer sideways than they stand, no ankle reaches the base, and the drawn leg has no step along
its surface.

Nightgowns on the dress form on legs: the slip and the maxi walked on all three engines in the
sweep, nothing in the form, no crossing edges, at rest after; frames looked at from the side (the
legs striding under the slip, a knee pushing the maxi forward, the form hanging over its base).
The e2e spec checks that Walk brings that form from the hanger and that turning it off brings the
pole back, the button in Spanish, and on the phone sheet.

Not verified: a real phone; the walk in a comparison (unit tests of `Showcase` only); the
drawn hip with nothing over it, which every garment on the legs form covers.

A clip recorded while the form walks (Dec 30, 2026, M1 Pro, Veil, the satin skirt): the e2e spec
records one and samples the form and the cloth at the video's 30 fps. The joints at the last frame
are 0.029 rad from the first (one frame's swing, as they should be; up to 0.073 rad, depending on
where in the step the clip starts); the cloth is 24–28 mm (mean
vertex, 115–127 mm worst) from where it was at the first frame, against 3 mm between one frame and
the next, and 10–13 mm a whole cycle later: it doesn't repeat, and in the video the folds popped at
the loop. With the last half second faded into the frames from just before the start, the clip's
first and last frames extracted from the MP4 show the same folds (PSNR 31 dB); a frame mid-fade
shows a faint double edge at the hem. Not looked at: a clip of the swaying form, on NeDO or Jolt,
or on a phone. A front frame of the swaying form shows its base flat on the floor.

### Tops that start outside themselves (Dec 30)

Before (`main`) and after, at rest 8 s after load on the M1 Pro at pixel ratio 2, one run each. "Built" is
how many edges cross in the garment as built, "settled" once it hangs:

| Veil, on the form | Built | Settled | Worst edge | fps |
| --- | --- | --- | --- | --- |
| Tee, S | 18 → 0 | 0 → 0 | 1.19 → 1.17 | 121 → 121 |
| Tee, XL | 162 → 0 | 62 → 0 | 1.38 → 1.37 | 80 → 120 |
| Fitted tee, XL | 100 → 0 | 0 → 0 | 1.26 → 1.21 | 121 → 120 |
| Hoodie, S | 24 → 0 | 6 → 4 | 1.40 → 1.40 | 121 → 120 |
| Hoodie, XL | 32 → 0 | 40 → 10 | 1.35 → 1.36 | 121 → 120 |
| Shirt, S | 28 → 8 | 14 → 5 | 1.18 → 1.20 | 120 → 120 |
| Shirt, XL | 56 → 4 | 59 → 4 | 1.45 → 1.17 | 120 → 120 |

`main`'s XL tee also never came to rest (1.9 cm/s; now 0.05). On the hanger every top is built with none
and settles with none, but the hoodie (6 to 8); the XL tee's worst edge there went from 1.17 to 1.28. In
size S, NeDO's tee and hoodie went from 18 and 24 settled crossings to none, Jolt's tee from 200 to 145,
and Jolt's hoodie from 5 to 10. Looked at from the front and the side: the tee keeps its dropped shoulders, and
the shirt's collar steps out a little at the shoulders on the form. The chiffon skirt was looked at
walking on Veil too: no bands, 120 fps.

The tops' 78 `physics` specs passed on the three engines, in two runs: 45 on the recut itself (Veil
`e60d7bf`), and the other 33 later, on Veil `96c250e`, with the robe's color and a hood with evenly spaced
columns (#156, not merged) on top. So 6 of the 33, the hoodie in fleece and in jersey, are of that hood.

### The robe (Dec 30)

On Veil `e60d7bf`, 10 s after load, M1 Pro, pixel ratio 2, one run each; fps over 3 s in quarter-second windows,
median and lowest:

| | Robe and nightgown crossing | fps | Worst edge |
| --- | --- | --- | --- |
| Slip alone, S (at rest and in the breeze) | - | 120, 120 | 1.07, 1.11 |
| Satin over the slip, S | 0 | 120, 120 | 1.22 |
| The same in the breeze | 0 | 120, 120 | 1.16 |
| The same in Sway | 0 | 120, 116 | 1.24 |
| Velvet over the slip, XL | 0 | 112, 100 | 1.17 |
| Velvet over chiffon, M | 0 | 120, 112 | 1.27 |
| Cotton over the long V-neck, S | 0 | 120, 120 | 1.22 |
| Satin over the long V-neck, XL | 0 | 92, 88 | 1.17 |
| Velvet over it, XL, in the breeze | 0 | 96, 88 | 1.16 |
| Satin over it, XL, in Sway | 0 | 92, 84 | 1.37 |

No garment crossed itself in any of these. Pulling the robe's front 46 cm to the side opened it, moved the slip 7 cm
and crossed nothing between them; the robe crossed itself in 2 edges, and its pulled edge reached 4.8×
its length. Five seconds after letting go it was back as before. Looked at from the front, side and
back: it reads as an open robe over a nightgown, least clearly in ivory, where both were the same
color. Since then the robe takes indigo or ivory, whichever contrasts more: looked at from the front in satin over
the ivory and the midnight slip, and in velvet over the wine long V-neck, and the two garments read apart in
all three. The panel's row was looked at on the three engines, in Spanish on NeDO, and the stage on a phone-sized
screen. `e2e/veil.e2e.ts` checks the slip and the long V-neck in XL, and passes on Veil `96c250e` too. Not verified: a real phone.
