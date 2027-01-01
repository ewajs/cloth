# Architecture

## Goal

A free, public, non-commercial demo that shows a generic nightgown simulated in real time, with a
switch to change the cloth engine live. Engines plug in behind one small interface so new ones can be
added without touching the scene, garments or UI. Three engines: Veil (our own XPBD solver, the
default on WebGPU), NeDO and Jolt (the fallback without WebGPU). A later commercial build can drop
the non-commercial engine (NeDO) entirely.

## Stack

- Vite + TypeScript (strict). UI is a handful of small [Lit](https://lit.dev) web components (no app
  framework), animated with [Motion](https://motion.dev) and drawn with [Lucide](https://lucide.dev)
  icons. Lit is used without decorators: Vite 8 does not transpile standard decorators and browsers do not
  run them yet, so reactive properties use `static properties` + `declare`.
- Three.js `WebGPURenderer` (falls back to WebGL 2 when WebGPU is missing).
- Static site on GitHub Pages; no backend.

## Layout

```
src/
  main.ts            bootstrap: renderer, camera controls, applies state changes, render loop
  state.ts           AppState (engine, garment, display, style, size, body, fabric, print, color, fit, motion) and its URL form; pure
  embed.ts           ?embed: the view for iframes, and letting the page around it scroll
  log.ts             the only way to the console: `[area] message`, debug only with ?debug
  debug.ts           ?debug: diagnostics overlay and the window.cloth API for browser tests
  showcase.ts        what is on stage: active engine + garment; live engine switch
  theme.ts           light/dark: system setting or the visitor's stored choice
  i18n.ts            UI language (en, es-AR): browser language or the visitor's stored choice
  generated/         lit-localize output (locale codes, es-AR strings); never edit by hand
  fabrics.ts         fabric looks (render side), color swatches and custom colors
  opening.ts         the first seconds: when the garment drops in, how it falls, when the gust comes
  share.ts           Save photo and Copy link helpers (crop, file name, download, clipboard)
  clip.ts            Record clip: the camera's turn, and MediaRecorder over a cropped copy of the canvas
  engines/           (how each engine works and is tuned: docs/engines.md)
    types.ts         ClothEngine / EngineFactory interfaces (the only thing the app talks to)
    registry.ts      list of engines in order of preference; first supported one is the default
    veil/            Veil: tiny factory + lazily loaded adapter over @ewajs/veil (fabric presets, convert.ts)
    nedo/            NeDO: tiny factory (index.ts) + lazily loaded engine and weights
    jolt/            Jolt: tiny factory + lazily loaded WASM module and soft body engine
  garments/          the kinds of garment and what each is offered in (garments.ts), parametric
                     garment mesh builders (slip.ts for nightgowns, top.ts for the tops, pants.ts
                     for jeans, skirt.ts for the skirt, sharing meshBuilder.ts), the
                     styles and sizes the panel offers, and the
                     try-on body (body.ts: measurements, recommended size)
  scene/             studio (backdrop, lights, themes), displays (hanger on an arm, dress form
                     drawn smooth inside its capsule colliders, legs form), garment mesh, lace, print, denim, weave (threads, seams
                     and hems up close), fit map and dissolve shaders
                     (how they look and why: docs/design.md)
  interaction/       pointer picking and dragging of the cloth
  tokens.css         design tokens: every color, size and duration, per theme (docs/design.md)
  ui/                Lit components, props down and events up: <top-bar> (brand, Share, Menu)
                     holds <engine-picker>, <credits-dialog> and <about-dialog>;
                     <cloth-panel> (the garment, in tabs) holds <chip-group>, <swatch-picker>
                     and <try-on-dialog> (dialogs are on <modal-dialog>); <stage-overlay> (loading pill, drag
                     hint); <debug-overlay>; the icon helper and motion helpers (tokens)
xliff/               es-AR.xlf: the Spanish translations (edit here)
test/                unit test helpers (read nedo-web-sim's packaged weights)
e2e/                 Playwright browser tests (local only; see README, Development)
```

### Data flow

0. `state.ts` holds what the visitor picked as one plain `AppState`, read from the URL on load.
   Every panel event becomes a patch of that state; `main.ts` applies it (`apply()`: switch engine,
   change display, rebuild the garment or recolor it; garment, style, fabric, print and color go to
   `Showcase.setLook` together, so Shuffle's changes rebuild the garment once) and mirrors it back to the panel and the URL
   with `history.replaceState`, leaving defaults out so links stay short. URL writes are held to one
   per 150 ms, the last always landing: dragging the color picker changes the state on every move,
   and Safari throws after about 100 URL updates in 10 s. Copy link builds the link from the state.

1. `registry.ts` lists `EngineFactory`s. Each has static `info` (name, backend, requirement,
   licenses) and a cheap `isSupported()`; heavy code loads only in `create()`.
2. `Showcase.useEngine()` creates the engine, adds the floor and the display's colliders, builds
   the garment (`display.buildGarment` with the selected style's parameters)
   and its render mesh, and hands both to `engine.addCloth()`. The engine binds the mesh and keeps
   it updated in `step()` (NeDO copies GPU buffer to GPU buffer, no CPU readback).
3. Picking uses `engine.latestPositions()`: a CPU snapshot a few frames old for GPU engines, which
   never write positions back on their own, and the current frame for CPU engines (Jolt).

### Languages

The UI is in English (the source strings) and Buenos Aires Spanish (`es-AR`, with voseo), using
[`@lit/localize`](https://lit.dev/docs/localization/overview/) in runtime mode as in Lux Studio.
It starts in the stored choice (`localStorage` `cloth.locale`), else in Spanish if any of the
browser's languages is Spanish (not only the first: Spanish is the demo's first audience), else
English. The language setting (in the menu) switches it live.

- Every visible string goes through `msg()` (with `str` for interpolations). Each component calls
  `updateWhenLocaleChanges(this)` in its constructor, because without decorators there is no
  `@localized()`. Names of things defined as data (displays, styles, fabrics, colors, engine
  notes) live in `src/ui/labels.ts`. The data modules keep only ids.
- To add or change a string: `npm run i18n:extract` updates `xliff/es-AR.xlf`. Add the missing
  `<target>` there, then run `npm run i18n:build` to regenerate `src/generated/`. Commit both.
  `npm run check` runs `i18n:check`, which fails on any missing translation.
- The Spanish strings load as their own small chunk, only for Spanish visitors.
- The URL does not carry the language: a shared link opens in the reader's own language.
- `?embed` (`src/embed.ts`) is a view, not state: the top bar and the panel are hidden by CSS (`:root[data-embed]`), the
  stage overlay shows only the loading pill (`quiet`), and the URL is left alone. The page around the
  iframe keeps its scroll: the canvas allows `touch-action: pan-y`, a touch that lands on the cloth
  cancels that, and the wheel only zooms with Ctrl (a trackpad pinch). If no engine starts, the
  message saying so still shows. Session storage may be blocked in an iframe, so `sessionStore` has a
  stand-in.

### Render resolution

`AdaptiveResolution` (`src/scene/resolution.ts`) renders at the screen's pixel ratio (at most 2)
and steps down to 1.5, 1.25 and 1 when frames stay under 50 fps for two one-second windows. A
learned solver and a Retina-sized render share one GPU, and on phones and older laptops both
don't fit. It never steps back up on its own, so it can't oscillate. Every engine switch starts
again from the best ratio, because each engine loads the GPU differently. `?debug` shows the
current ratio.

### Too slow to keep (`src/slowEngine.ts`)

Below about 15 fps a lower resolution can't rescue an engine: NeDO on Linux Chrome sits at 3 fps
at pixel ratio 1, because Chrome validates every indirect dispatch on the CPU (see
verification.md), and a GPU engine can meet the same on any device. The guard watches whichever
engine runs, so it covers the default (Veil) as it covered NeDO. `SlowEngineGuard` takes over where `AdaptiveResolution` gives up. It is fed every
frame's duration, like `AdaptiveResolution`, and trips once when the running engine stays under
15 fps for three consecutive one-second windows, after a 3 s warm-up. It doesn't wait for the
resolution to step down through every ratio (that takes 12 s or more): at 15 fps the problem is
not pixels.

- **What doesn't count.** Frames longer than 1 s are hitches (a shader compiling), not a frame
  rate. One second, not less, so a device rendering at 1–2 fps still trips. A hidden tab, an engine
  or display loading, a clip recording and two stages side by side pause it, and the warm-up
  starts again after a pause, since each changes what the GPU does. Jolt isn't watched: it is
  where a slow engine falls back to.
- **What tripping does depends on who chose the engine.** If it was the automatic default (no
  engine in the URL and none picked), `main.ts` switches to Jolt: the state and the URL say
  `engine=jolt`, as when an engine fails to start. A notice says why ("Veil ran at 3 fps on this
  device, so we switched to Jolt", with "Try Veil anyway"). If the visitor asked for the engine
  (`?engine=nedo` or a pick), it keeps running and the notice offers "Switch to Jolt" instead.
- **Remembered per browser and engine.** `localStorage['cloth.slow.<engine>'] = { ua, fps, at }`,
  keyed on the user agent. A later visit from the same browser version that asks for no engine
  starts on Jolt directly if the default engine has a record, with no message; a new version
  measures again, since an update may fix it. "Try Veil anyway" forgets it. A record from before
  Veil (`cloth.nedo-slow`) moves to `cloth.slow.nedo` on load: it says NeDO was slow, not Veil, so
  Veil is measured afresh.
- **Testing it.** `?debug&frameDelay=120` holds every frame of any engine but Jolt 120 ms (about
  7 fps), so `e2e/slow.e2e.ts` exercises both paths on a fast machine.

### Diagnostics (`?debug`)

`?debug` turns on debug logs, a small overlay (engine, renderer backend, fps, CPU step time, mesh
size) and `window.cloth`, a read-only API that returns the cloth's latest positions, rest shape,
triangles, pins and colliders as plain arrays. Browser tests use it to check the cloth itself:
`e2e/physics.e2e.ts` lets every engine × display × style settle and fails if any point sinks into a
collider, and reports edge stretch.

### Engine selection

- Default: first supported engine in `ENGINES` (Veil when WebGPU is available, Jolt otherwise),
  unless this browser found it too slow before (see "Too slow to keep"). The menu lists the
  engines in the same order: Veil, NeDO, Jolt.
- **When an engine can't start** (its module or weights fail to load, a pipeline fails), the
  engine that was running stays; on the first load Jolt starts instead, since it runs on the CPU
  and doesn't share the GPU's trouble (then the next supported engine, if Jolt doesn't run). If the
  GPU device is lost, the page reloads on Jolt (`deviceLoss.ts`), whichever GPU engine was
  starting.
  Unsupported engines stay visible in the panel with how to get them (e.g. which browsers have
  WebGPU, and to leave Instagram's in-app browser).
- Switching is live: the new engine loads in the background, then replaces the old one and the
  cloth starts from rest. Changing style or fabric rebuilds the cloth in the same engine; color is
  render-only. Changing display reloads the engine, because engines cannot remove colliders. The
  display goes up only once the new engine exists and the old garment has dissolved: if the engine
  can't even be created, the old garment keeps running on the old display and the state goes back.

### Garments

`garments/garments.ts` lists the kinds of garment (`?garment=`; nightgown first, the default) and,
for each, the displays, fabrics, prints and (optionally) swatches it is offered in, how it is sized
on a try-on body, plus whether it has styles to pick
(nightgowns: `STYLES`; the tee: `TEE_STYLES`, oversized or fitted). The panel offers only those, and `withGarment` in state.ts keeps a
state consistent with them after every change: switching to a garment brings its own first display,
fabric, print and swatch when the current one isn't offered (jeans come in indigo, black, a light
wash or white; a custom color stays). The style is kept while another garment is on
(it is left out of that garment's URL), so switching back restores the nightgown as it was. The
tee's style has its own field for the same reason (`AppState.teeStyle`): a garment kind names the
field its styles are picked in (`GarmentRules.styleKey`), both are written as `?style=` for the
garment on show, and since their ids differ, reading `style` fills whichever it names. The panel's
Style row, Shuffle and the photo's file name follow that field; `Display.buildGarment` takes the
fitted tee's pattern in `hints.top`. Links
leave out a garment's own defaults, so `?garment=<id>` alone opens it in its first display, fabric and print. Each display
builds every kind (`Display.buildGarment(garment, style)`).

### Displays

A `Display` is what the garment is shown on: a visual, its colliders and a garment builder that fits
the slip to it. The hanger has no colliders (the top of each strap is pinned to the bar). The dress form
collides as a set of capsules, which every engine supports, and is drawn as a smooth torso fitted
just inside them; the
slip is built rounder around it and the top of each strap is pinned on the shoulders so nothing
slides off. Orbit is the camera circling on its own (OrbitControls auto-rotate, given the frame time so
a turn takes 20 s at any frame rate), not a moving collider;
every frame the studio rig (backdrop and lights) and the hanger's arm turn to face the camera
(`faceCamera` in main.ts, `Studio.face`), so every angle gets the same studio shot.

**A form that moves (`scene/formMotion.ts`, Sway in the panel, `?motion=turn`).** The dress form
and the legs form can turn and sway with the garment following; the hanger stays on its arm.

- `turnPose(phase)` is a pure function of the motion's clock: the form turns 270 degrees and back
  every 6 s, its speed following a sine (still at both ends, 2.47 rad/s at its peak), leaning 2
  degrees to each side twice per cycle. A `FormPose` is a rigid move from rest: `yaw` about the form's vertical axis and
  `lean` to its side, pivoting where the axis meets the floor.
- `FormMotion` runs that clock: it eases up to speed over 1.5 s when the motion goes on and eases
  to a stop when it goes off, so the cloth is never jerked. Stopped, the form stays where it is;
  going on again continues from there. The clock runs slower for an engine that can't take the
  turn's peak (`maxTurnSpeed`: NeDO takes it whole, Jolt at half speed; docs/engines.md), the
  slowest engine on stage setting it for all. `main.ts` owns the one `FormMotion`, as it owns the one
  `Breeze`, and hands its pose to every showcase before each step.
- `Showcase.setPose(pose)` applies it three ways, all the same move (`posePoint`; a unit test
  checks it against three's own matrix): the drawn form (`rotation.set(0, yaw, lean, 'YXZ')`),
  every collider (`engine.moveCollider`) and the garment's pins (`engine.movePins`). A twin's form
  makes the same move about its own axis.
- Everything else is built where the form stands: a new garment, an engine's colliders after a
  switch, the fit map's body. So nothing ever has to jump to a pose, and engines need no
  "teleport". A showcase whose engine can't move (`capabilities.maxTurnSpeed` of 0; none today) keeps the pose it has and
  remembers the one asked for; the next engine that can starts there.

**A form that walks (`scene/formRig.ts`, Walk in the panel, `?motion=walk`).** The legs form
walks on the spot, for the skirt and the jeans, and so does the dress form, on legs, for
nightgowns.

- A pose also has `limbs` (`Limbs`): each thigh swung at its hip, each knee bent, the pelvis and
  the chest turned against each other, the hips swayed over the standing leg, the arms swung
  (for forms that get arms later). `walkLimbs(phase)` is a pure function of the walk's clock: one
  cycle, a step with each leg, every 1.4 s, the second half the first with the sides swapped.
- `flexPoint(p, bone, limbs, joints)` says where a point of a bone goes: a shin bends at the knee
  and then goes with its thigh, a thigh swings at the hip and goes with the pelvis, the trunk
  twists between pelvis and chest. A point at a joint lands in the same place for both bones that
  meet there, so joints never open. The legs form's capsules each belong to one bone
  (`legsBones`): the pelvis and the top of each leg, inside it, are the trunk; from the hip joint
  to the knee the thigh; below it the shin. Limbs bend first, then the whole form makes its rigid
  move (`posePoint`), so a form can stop mid-turn and walk there.
- The drawn form bends with them (`flexLegsForm`): the pelvis by the trunk's twist, and each leg's
  surface by a blend of trunk, thigh and shin over 5 cm either side of the hip joint and the knee,
  so the surface stays in one piece there. Its vertices are moved on the CPU (about 12,000 a
  frame) and its normals rebuilt.
- **The stand.** A form walking on the spot can't stand on rods under its ankles, and feet sliding
  on a base look wrong. So as the walk eases in (`limbs.float`), the two rods sink into the base
  and a rod comes down from above to the waist: the form hangs, clearly, its legs free. The base
  stays on the floor (the jeans' hems still rest on it).
- **Nightgowns walk on the dress form on legs** (`walkerForm`, form kind `walker`): the dress
  form's capsules with the legs form's two legs under them, starting inside its hips, and the
  same rig. It is a display of its own, shown only while walking (`formOf` in main.ts picks it
  for a nightgown with `motion=walk`), so the dress form everyone knows keeps its pole. Turning
  Walk on or off there swaps the display, which reloads the cloth as any change of display does.
  It has no stand at all: it always hangs from its rod, over the base. A garment says whether
  there are legs under it with `walks` (`GarmentRules`): nightgowns, jeans and the skirt do, tops
  walk on the mannequin (their own form with arms has no legs).
- **The mannequin** (`src/scene/mannequin.ts`, display `mannequin`, form kind `mannequin`): a
  whole figure, a third choice in "Shown on" for every garment: nightgowns, the skirt, the jeans,
  and the tee, the hoodie, the shirt and the robe with their sleeves on its arms
  (`mannequinTopFrame`: the dress form's shoulders, its own arm, and all of it to start clear of). It is the forms
  that exist, joined: the dress form's capsules down to the pelvis (`bodyForm` leaves out its two
  lowest levels, so the crotch is the legs form's and jeans start outside it), the legs form's two
  legs, the A-pose arms from shoulders 45 mm broader (and moved apart with the bust in the larger
  sizes, so the room under the arm doesn't shrink), plus four capsules that
  slope its shoulders, a head, two hands and two feet: 52
  capsules, of the 64 a Veil world holds. So sizes and the try-on body shape it as they shape the
  dress form, and garments are the ones built for the dress form and the legs form.
  - Its shoulders slope (`shoulderSlopes`): on each side one capsule from the neck to the end of the
    dress form's shoulders and one from there into the top of the arm, over the step and the notch
    that were there. What lies on them follows: a nightgown's straps are as much longer
    (`SlipParams.strapRise`), so the rest of it hangs where it does on the dress form, and a top's
    shoulder seam runs over them (`TopFrame.shoulderSlopes`).
  - Each height of its trunk and legs is then moved forward or back (`stood`, along `POSTURE`), for a
    figure's line from the side. Girths don't change; `mannequinPantsFrame` hands the same line to
    the waistbands (`PantsFrame.middle`), so they sit around the body where it now is.
  - It stands on its own feet on the floor: no pole, no base, no rod from above. Walking on the
    spot, each foot stays level about its ankle (a `foot` bone) and the whole figure comes down by
    what the lower ankle rose (`footDrop`), so one foot is always on the floor and it bobs about a
    centimeter, lowest with a leg to each side. That reads as a figure walking in place; a rod
    would say "shop fitting" about something that has a head.
  - **Arms out to build, down at rest.** Every garment is built around arms held 35 degrees out
    (a flared skirt or a babydoll starts as a cone that arms held closer would stand in). The
    showcase holds them there for 2.5 s after a build or a Reset, while the cloth settles, then
    lowers them over 3 s to 20 degrees (`Limbs.armsDown`, 0 to 1, of `Joints.armsDown`): slowly,
    so they push the cloth aside. Lowered, an arm keeps 8 mm or more from the body below the
    armpit in every size (a unit test holds 6, twice a 3 mm cloth's contact thickness). The tee and
    the shirt take the same 20 degrees, clean on Veil; under the thicker hoodie and the robe the
    arms come down less (`GarmentRules.armsDown`): to 29 and 27.5 degrees.
  - **At ease** (`Limbs.stance`, 0 to 1, of `Joints.stance`, a `Stance`): the same easing that
    lowers the arms bends the elbows and shifts the weight onto one leg, and walking takes the
    stance away again (`1 - float`). The free knee's bend is not written down but solved
    (`atEase`): whatever leaves both feet flat on the floor in that size. No capsule was added for
    it: an arm already was an upper arm and a forearm.
  - **It walks in any garment.** A top's own form has no legs, so Walk on a top moves it to the
    mannequin (`motion-change` in main.ts); the robe comes off to walk, as on the dress form.
  - The same rig moves it (`mannequinBones`, `mannequinJoints`): head, neck and chest are the
    trunk, each upper arm an arm bone, each forearm with its hand a `forearm` bone, each foot a bone of its own under its shin. Still, Sway and Walk are one
    display, so switching between them does not rebuild the garment.
  - The drawn figure is one skin (`src/scene/figure.ts`, a three.js `SkinnedMesh`; how it is made:
    [design.md](design.md), "Mannequin"), with a faceless head (a skull and a jaw) and hands whose
    fingers are one. Each vertex follows up to four bones, easing from one to the next around a joint, and the
    GPU bends it: posing it costs the page under 0.1 ms a frame, where moving the old parts on
    the CPU cost 8. A bone of a skin moves in one piece, so the trunk, which twists, is two of them
    (`pelvis` and `chest`, `SkinBone`). `bendFigure` reads each bone's move off `flexPoint`, the
    function that moves the capsules, so the two can't drift apart.
  - Comparing two sizes or two fabrics puts two garments in one world, and two mannequins are 104
    capsules: those comparisons go to the garment's own form (`withGarment`, `forTwo` in
    main.ts). Comparing engines keeps it (a world each).
- **The pole is a collider of the display, not of the form** (`STAND_POLE`, marked `stand`), so a
  skirt blown back rests against it. `dressForm()` stays the body alone: the drawn torso, the bones,
  the garments and the fit map are all made from it. It is a capsule 43 mm in radius around a pole
  drawn 11 mm: engines collide the cloth's vertices, so anything narrower than the mesh's widest edge
  (68 mm across, at the XL maxi's front hem) slips between two of them. A unit test holds it to
  that edge, stretched by a fifth, in every style and size. The legs form's rods have none: they are
  9 cm long, under the ankles.
- Unlike the turn, the walk doesn't stop where it is: turned off, the limbs ease back to standing
  over 1.5 s while the legs keep their rhythm, so a form never freezes mid-stride.
- **A garment is always built on a standing form.** It can be turned with the form (a rigid
  move), not bent with it. So before a garment is built or reset, `Showcase` straightens the form
  where it stands, gives the engine one short step to bring its colliders there (with the garment
  that is leaving), builds, and then eases the limbs back into the walk over a second (`supple`).
  No leg is ever swept through a new garment.
- How fast: `capabilities.maxStrideSpeed`, the fastest a thigh may swing on an engine, rad/s
  (docs/engines.md, "A form that walks"). The walk's clock runs slower for an engine that takes
  less; 0 turns Walk off there, with the reason under the buttons.

What the rest does while the form moves, simplest first:

| | |
| --- | --- |
| Pulling the cloth | works as ever: the pointer's target is in the stage's space |
| Fit map | measures against a form standing still, so it and a motion turn each other off; on a form stopped mid-turn it measures against the form where it stands |
| Comparing engines, sizes, fabrics | every form makes the same move; one on an engine that can't move stands still |
| Reset | puts the cloth back at rest on the form where it stands (the garment is built again there) |
| Save photo, Record clip | capture what is on stage; for a clip the motion runs a whole number of cycles in its 8 s (a little slower: five walk cycles instead of 5.7, one turn instead of 1.3), so the clip still loops. The pace eases there first (`FormMotion.loop`, `steady`), the cloth gets a second at it (`CLIP_LEAD_SECONDS`), then recording starts; afterwards the pace eases back. The cloth doesn't repeat as the form does, so the clip's last half second fades into frames kept from just before its start (`CLIP_FADE_SECONDS`, `ClipRecorder.keep`), the camera already on its turn. A standing form is recorded at once |
| Orbit | still orbits the camera, on top of the form's own turn |
| Reduced motion | a `?motion=` link opens with the form still; pressing Sway starts it, as it was asked for |

**Arms, for tops.** Tops go on the dress form with arms held out in an A-pose, 35 degrees from
vertical (`formArms` in dressForm.ts; a garment kind asks for them with `form: 'arms'`). Each arm
collides as two capsules (upper arm, forearm) and is drawn as a tapered limb a few millimeters inside
them, rounded at the wrist. The pose leaves about 5 cm between the arm and the side of the
bust, so a sleeve hangs around its arm instead of lying on the torso: Jolt has no self-collision
(yet), and a sleeve pressed against the body panel would pass through it. Nightgowns keep the
armless form. The arms follow the shoulders when the form is graded; their length doesn't change.
The arms are colliders, so a form with arms is a different display (`createDisplays(girth, body,
arms)`, cached separately), and switching between a top and a nightgown reloads the engine. The
form with arms frames the upper body (focus 1.1 m, 3.4 m away) instead of the whole length.

**Tops on the hanger.** The tee, the hoodie and the shirt hang on the hanger too (their default stays
the form with arms). The hanger has no colliders, so the bar holds everything: `buildTop` takes a
`pinReach`, and on the hanger it pins the whole shoulder seam out to the shoulder point instead of
only where the shoulder capsule is (as the nightgown's straps are pinned to the bar). `hangOnBar` then
lifts the top so each pinned vertex rests 4 mm over the bar's arc, interpolating the lift between pins,
and centers the seams on the hook. The top is built from the form's frame with the chest and hem
depth cut to 33% (`HANGER_TOP_DEPTH`): Jolt's bend constraints keep the curvature of the shape they
start from, so a top cut round for a bust kept a bust on an empty hanger; the flatter cut hangs flat,
and with no colliders nothing pushes it back out. Flatter, Jolt presses the jersey tee's front and back together
into folds that pass through each other. The sleeves are cut flatter still, at 25%
(`TopParams.sleeveDepth`, `HANGER_FLAT`), and so is a bare neckline. Round sleeves on the flat body stood off it
like wings from the side, and the tee's 14 cm deep neckline made a cone. A collar or a hood keeps
the neckline it was shaped around. So flat a cut spaces its body's columns evenly along the chest's
outline (`TopParams.evenColumns`): spaced by angle, as on the form, they crowded into 5 mm slivers
down the side seams, whose edges a few millimeters of solver error doubled (the physics e2e's worst
edge bound is 2×). Its armholes span as many of those columns as reach as far in from the side as
the angle spacing's (`armholeSpan`: 2 instead of 4); counted along the outline, they cut 3 cm
further into the front and back, and the sleeve hanging from that long underarm pinched the body's
sides in below it. Only Jolt needs the even spacing: the showcase passes the engine's
`capabilities.evenEdges` to `buildGarment`, and NeDO keeps the angle spacing, which gives the
shirt collar finer columns and crisper points. Jolt's self-collision keeps long sleeves off the
body, which is why this waited for it. Tops on the hanger frame closer (focus 1.42 m, 2.5 m away).
Jeans and the skirt stay on the legs form.

Switching garments picks the display with `switchGarment` in state.ts: from a kind's default display
the new kind starts on its own default (a nightgown on the hanger becomes a tee on the form); from
another display it stays there if the new kind is offered on it (a tee on the hanger becomes a
shirt on the hanger, or a nightgown on the hanger), and `withGarment` settles the rest. The Display
row lists what the garment is offered on in one order, Hanger before Dress form (`DISPLAY_ORDER`).

**The legs form, for trousers and the skirt.** A garment kind with `form: 'legs'` is shown on a lower-body form
(`legsForm` and `createLegsForm` in dressForm.ts, `display=legs`). Its pelvis is the dress form's own
capsule levels from just above the waist to the crotch, so its waist and hips are the dress form's
in every size and try-on body. Each leg is a stack of vertical capsules along a tapered profile
(`LEG_PROFILE`: axis offset and radius at each height), from inside the pelvis, so the thigh grows
out of the hip, to the ankles. The legs stand a little apart: from the crotch down there are at least
2.5 cm between the thighs (unit tested), room for two inner seams. The legs grow with the hips,
fully at the thigh and half as much at the ankle. They are drawn with the same `formRings` as the
torso, around an axis that follows each leg (`FormRingOptions.axis`), and stand on two thin rods
on a base. Framed tall like the maxi (focus 0.62 m, 3.1 m away).

**The skirt (`garments/skirt.ts`).** `buildSkirt(frame, params)` builds a near-circle skirt to just
below the knee on the same `pantsFrame`, because the legs form already has the waist and hips a skirt
is sized by, and legs inside it are what it swings around:

- **The band:** three rings, 3.6 cm tall, just below the natural waist, shaped as the jeans' seat.
  All of it is pinned, so it stays a clean band (and can turn with the form once pins can move).
- **The skirt** starts as it is cut, not as it hangs. Straight lines run out from the band's bottom
  ring, spread evenly around, down a cone. A full circle would be a flat ring; a cut 0.9 of a circle
  is a cone sloping asin(0.9) from the vertical. So every edge starts at its cut length and nothing
  starts folded or crossed. The skirt falls from there and the engine makes the folds. A 1 cm wave in the
  cone seeds broad, uneven ones.
- **Columns double** 14 cm down (56 to 112), as the hem is about five times the waist: edges run
  from 1.2 cm at the waist to under 4 cm at the hem. About 2,500 vertices.
- **Prints lie on the flat cut** (`GarmentMesh.cut`, meters on the piece of fabric) instead of
  counting turns around, which would make them five times larger at the hem than at the waist. There
  is no seam: the print covers the full circle.

**The jeans (`garments/pants.ts`).** `buildPants(frame, params)` builds one welded manifold mesh
around the legs form (`pantsFrame` in dressForm.ts: the form of the jeans' size to follow, the form
they are on to clear, the leg axes and radii, the waist and the crotch):

- **The seat:** rings from the waistband (3 cm below the natural waist, a mid rise) down to the
  crotch seam, 1.5 cm below the crotch. Each ring is a superellipse (exponent 3, squarer than an
  ellipse, so it clears the pelvis's corners) as wide and deep as the form at that height plus ease:
  4 mm at the band, easing to 1.4 cm from the hips down. Width and depth are found by marching rays
  in from outside the form every 5 degrees. Lower down, the same ring encloses both thighs.
- **The crotch seam:** a row of vertices under the crotch from the back center to the front center.
- **Two legs:** each leg's first ring is half the seat's last ring (front center, around its own
  side, back center) closed by the seam, which both legs share, as trousers are sewn. Each ring
  runs counterclockwise around its leg, so every triangle faces out. The leg is lofted down the
  form's leg: every vertex keeps its direction around the leg's axis while its distance eases, over
  6 cm, from the D shape to a round tube. The tube tapers from the thigh (9 cm) to the knee (7.2
  cm) and runs straight to the hem (6.8 cm). It never comes closer to the form's leg than 8 mm, nor
  within 5 mm of the middle, so the legs start apart.
- **The break:** the hem sits 3 cm above the floor, just over the form's round base (2.2 cm high),
  which the legs display adds as a plane collider, so the hems rest on it. The bottom 20 cm of each
  leg is cut 30 % longer than the room it has: its rings ripple in and out (alternating ring to
  ring, uneven around the leg and turning from ring to ring), so the extra cloth stacks on the base
  in diagonal folds, the way jeans break on a shoe, instead of folding like a bellows.

The waistband's top ring is pinned, like a belt; the band's rows are 6× stiffer to bend
(`ClothSpec.stiffness`). About 2,200 vertices in every size. Unit tests check it is manifold (every
edge on one or two triangles, open only at the waist and the hems), wound consistently and facing
out, free of slivers, clear of the form and of a try-on body, and continuous around (see below).

Prints count the seat's turns all the way down the legs (`turnScale` 1). A leg's first ring keeps
the seat's `around`, so stripes run on from the seat without a seam. Over the loft (`LOFT_LENGTH`)
they ease into turns spaced evenly by direction around the leg's axis (`evenAroundLeg`): the outer
side keeps the seat's half turn, and the inner side takes the same turns per radian. The ring then
adds up to less than a whole turn, so the print jumps at the middle of each inseam, where trousers
are sewn. Before, the seam's few columns spanned a whole half turn, and stripes ran about five
times denser down the inner leg. Prints narrow with the leg, as on a gore. The -x leg's first row
has a jump at the middle of the crotch seam, between the legs.

**The tee (`garments/top.ts`). `buildTop(frame, params)` builds one welded mesh: a body tube from
the hem up to the armpits; front and back panels from there up to the shoulder seam, where the back's
top row is the front's (welded, like a sewn seam), with the neckline dipping lower in front; and two
sleeves. Each sleeve starts as the armhole loop (the armpit, up the front panel's edge, down the
back's) and is lofted around the arm: every loop vertex slides along the arm's axis to the hem while
its distance from the axis eases to the sleeve's radius, so the sleeve follows the arm from the start
and ends square to it. The shoulder seams, over the form's shoulder capsule, are pinned. They run as
a taut line from the neck to the sleeve (`tautOver`): following the form down into the dip between the
shoulder and the arm, as they did until Dec 31, 2026, drew a square step there, with the sleeve
starting higher than the seam ended. The columns that end at the top are spaced evenly along the
neckline, one of them always at its corner with the seam, and then along the seam (`panelTops`).
Going straight up, only two or three landed on each quarter of the neckline, up to 57 mm apart, which
showed as straight cuts. The panels' rows are spaced along their curve, closer where it turns in over
the shoulder (`panelProfile`), and the quad at the neckline's corner is split the short way: the form
showed through the long faces there as small specks. The collar starts 1.6 layer gaps farther out than
the clearance (`COLLAR_CLEAR`), over the shirt. The robe keeps its seams and columns as they were (its
front edges are where its columns are). Wherever the shape starts closer than 6 mm to a capsule (the rounded shoulders, under the arms), it is pushed
out, so the cloth never starts inside the form. The body is pushed a layer gap further than the
sleeves: where it is as wide as the room beside the arm, both were pushed onto the same surface, and
the hoodie, the shirt and the fitted tee started with 16 to 100 edges of body and sleeve through each
other at the underarms, depending on the size. The armholes also deepen with the size, as the
shoulders widen (`gradeTop`); at one depth, XL's sides started against the arms. The oversized
tee's body is wider still, so its armholes deepen as fast as the body widens (`TopParams.dropped`),
and its side folds start a tenth of the body lower than the others (`DRAPE_SIDE_DELAY`): they swell
outwards right behind the sleeves. `TopFrame` (from `topFrame` in dressForm.ts) is what
the builder needs of the form: shoulder line and span, the arm's joint, direction and radius, and the
colliders. `TopParams` is the cut (chest, hem, armhole depth, neckline, sleeve), graded with the
size. Sleeves get a `turnScale` attribute (their ring's perimeter over the body's), so a print keeps
its size from the body onto the sleeve instead of stretching the body's count of stripes around the
arm. The tee comes in two styles (`TEE_STYLES` in styles.ts, `?garment=tee&style=fitted`). The
default, oversized, is a relaxed, boxy cut with dropped shoulders: its shoulder seams run 4.5 cm past
the arm's joint onto the upper arm (`shoulderPointOut`), its armholes sit 5 cm lower than the
other tops' (`armpitDepth`), and its body is as wide at the hem as at the chest (43 by 27 cm at
size S, no waist shaping). The roomy body falls from under the arms in deep folds at the sides,
and the straight sides keep it from swinging out at the hem. Below the bust its body rings are cut
with six gentle waves (`TopParams.drape`), a fifth longer than their silhouette, for soft folds in
front and behind, where wider plain rings fall as a smooth trapeze. They reach full depth a quarter
of the way down and keep it, since easing them in to the hem cuts a flare instead. The fitted tee
(`FITTED_TEE`) has set-in shoulders, as the hoodie and the shirt do: its seams end 2.5 cm past the
arm's joint and its armholes sit 21 cm below the shoulder line. Its body is 37.6 by 22 cm across
the chest and 36.4 by 24.4 cm at the hem (size S), 12% narrower halfway down than a straight line
between them (`waistShaping`), so it follows the form and doesn't swing out; its six waves are
shallower (10% slack), for a few soft folds below the bust. A wider hem than the chest made the
earlier fitted tee read as an A-line swing top, mostly on Jolt. The hoodie (its
rib band gathers it) and the shirt (woven, with its placket) keep smooth rings. The tee is the template for the next tops: a new `TopParams` or a few more pieces on the same
frame.

**The hoodie** is the same builder with `DEFAULT_HOODIE`: longer and roomier, long sleeves narrowing
to the cuff, and a hood (`TopParams.hood`, `buildHood` in `garments/hood.ts`). The hood is built as it
lies when pushed back: a pouch around the neck, deepest between the shoulder blades, with the face
opening on top. Each of its columns rises from a place on the neckline and is one cross-section of the
pouch: up a little (`stand`), over, out along the garment to the pouch's fold (`overShoulder` past the
neck at the sides, `drop` down the back), around it, and back up on the outside to the opening's
edge. So its lining is inside and shows only from above. Towards the throat the section unfolds into a
short edge standing up from the neckline, which frames the neck in a V. The neckline is
coarser than the hood needs, so its edges are split for the hood's columns, and columns have as many
rows as they are long.

The hood is laid on the garment as built (`HoodBed`): places on it are given as how far to the side
and how far back over the shoulder line, and the surface there gives the height and the slope. Over
the hanger's cut, whose shoulder line is a knife's edge, it goes as over a ball, and under the
neckline, where the flat cut falls away, it hangs plumb. It keeps 2.5 layer gaps of air under it
(`HOOD_GAP`), so `clearOf` leaves it alone. The hanger's hood is cut smaller and flatter
(`hangingHood`): with no back under it, it swings in against the back panel, and as big as on a body
Jolt let it through the panel and out of the chest. As built it crosses nothing, in every size, on the form, the
hanger and the mannequin, and from behind only its outside shows (both in `top.test.ts`).

Until Dec 31, 2026 the hood was a tube bent back over the neck, closed at the crown. Bent back, its face
opening ended on the outside: it lay open with its lining showing and a square bottom, whatever the
opening's width or the crown's shape.

**The shirt** is the same builder with `DEFAULT_SHIRT`: woven, so it has no rib (its cuffs are
narrowed bands, `rib.ribbed: false`, and its hem is not gathered, `rib.hem: false`), long sleeves,
a curved shirttail hem and a turned-down collar.
- **Shirttail** (`TopParams.hemCurve`): each column of the body ends `hemCurve · cos²θ` lower at
  the front and back center than at the sides (8 cm), so the hem curves up over the hips.
- **Collar** (`TopParams.collar`, `buildCollar`): sewn to the same neckline loop the hood uses. A
  stand rises straight up the neck (`stand`), rolls over (`COLLAR_ROLL`) and falls outward and down
  (`fallOut`, `fallDown`). Near the front center the fall lengthens into the two points (`point`,
  over `COLLAR_POINT_SPAN` of the neckline) and turns towards its own side (`COLLAR_SPREAD`), so
  the points frame the top button. Without the turn the two ends met below the throat and hung like
  a cravat. Each column's edge is cut in the air, then slid back level towards the neck until it
  rests on the shirt beneath it (`lieOnShirt`: `COLLAR_LIE` over the nearest shirt vertex, taking
  the shirt to settle within `COLLAR_SETTLED`, 3 cm, of the form: below the front of the neck it
  hangs about that far out, and at 1.5 cm the points started inside it and were pushed off the
  chest). On the hanger, which has no colliders, the dress form's capsules are passed as
  `TopFrame.collarForm`, only for this, so the collar keeps its shape from the form instead of
  dropping straight down over its stand. The fall runs straight from the
  roll to it, kept outside the stand. A flat cut's shoulder seam is a sharp ridge, higher and
  flatter than the form's shoulder, so the fall of the column over each seam is
  lifted to lie a layer gap (and the margin) above it (`ridge`), instead of dipping under it and
  crossing it. The same lift on the form took the collar's crossings with the panels from 12-14 to
  4-8; the rest are panel edges cutting between two collar vertices in front of the shoulders. Extra collar columns beside each seam, lifted less and less, made the rise gradual
  but let Jolt's collar ends cross at the throat (6 to 18 edges at rest), so there are none. Cut in the air, the back stood out like a shelf and the
  points stood off the chest; laid on the shirt they lie flat, and they are longer (`point` 1.3)
  so they still reach down the chest. The collar is 8× stiffer than the fabric
  (`COLLAR_STIFFNESS`, see below), as an interfaced collar is.
- **Placket and buttons** (`TopParams.placket`, `GarmentMesh.placket`, `src/scene/placket.ts`):
  drawn in the shader, not modeled. The front band is measured on the pattern, in meters across
  from the front center (from `around`, times the body's perimeter) and up from the hem
  (`fromHem`): a stitch line down each edge of the band and pearly round buttons `spacing` apart,
  from `lowest` up to just under the collar. They stay off the sleeves, the collar and the fit map.

**The robe** (`garments/robe.ts`, `DEFAULT_ROBE`) is the same builder again, cut to be worn open over
a nightgown (`?robe=velvet`, or `?robe` for satin; satin, velvet or cotton). `TopParams.openFront`
leaves out the columns that would end on the front neckline, from the shoulders to the hem, so each
front edge falls from the side of the neck.

- **Where it is offered:** over the slip and the long V-neck (`takesRobe`); the other styles are
  wider than it and would start through it. Only on the form (it hangs from shoulders and arms), not
  while comparing, which would put four garments on one engine, and not while walking, as the form
  that walks has no arms: `withGarment` takes it off. Picking it in the panel brings the form and
  stops both. The form is the one with arms, framed as nightgowns are
  (`FormKind` `'robe'`). It is plain, in indigo or ivory, whichever contrasts more with the nightgown (`robeColor`).
- **Two cloths, one engine:** the garment and the robe are two `addCloth` calls, each with its own
  fabric. Only an engine with `capabilities.layers` gets the second one: Veil, whose
  self-collision also covers the other cloths in its world. Jolt's pass and NeDO aren't set up for
  two garments on one body, so there the row stays with its fabrics disabled and says why, and the
  nightgown is shown alone; the pick comes back with Veil.
- **Starting apart:** a solver keeps two layers on the sides they start on. The robe's rings are
  wider than the nightgown's at every height, its panels turn squarely over the shoulders
  (`panelRound`) to pass over the straps, and low armholes (31 cm) leave the nightgown, the robe and
  its sleeve room beside the arm. `robe.test.ts` checks every size, chiffon's finer mesh and three
  try-on bodies: a contact thickness apart at least, crossing nowhere.
- **Staying apart:** contact is vertex against triangle, and between two vertices 3 cm apart the
  robe cuts 2 to 4 mm inside the curve of a shoulder, so at the fabrics' own 3 mm the straps came
  through (21 to 31 crossing edges). `ClothSpec.contact` asks for more room for this cloth: 8 mm up
  to S, growing to 12 mm at XL, where the straps' pinned ends stand further out from the shoulder.
  The robe starts twice that above the shoulders (`robeCut`) and settles onto the straps.

About 2,900 vertices at size S and 3,400 at most.

**Stiffer parts** (`GarmentMesh.stiffness`, passed to the engines as `ClothSpec.stiffness`): a
per-vertex multiplier on the fabric's bending stiffness, 1 by default. The hood ramps up to 30
(`HOOD_STIFFNESS`) over its first three rows from the neckline, so the pouch keeps its round shape, as a lined, double-layered hood does. Jolt divides each bend constraint's
compliance by the mean of its four vertices and, where it is over 1, keeps the constraint's sewn
angle instead of bending towards flat. NeDO sets bending per body, so it ignores the hint; its hood
reads as a hood without it. The shirt's collar uses the same hint, at 8: on NeDO it holds its
points anyway.

**Rib bands** (`TopParams.rib`): the hoodie's last 6 cm at the hem and at the cuffs are cut 15%
smaller than the cloth above (the cuffs to 4 cm around the arm), so they gather it: the body blouses
over the waistband and the sleeves over the cuffs. The mesh's topology doesn't change; only the
rest shape narrows. `GarmentMesh.ribHeight` tells the shader to draw knitted ridges below that
height (`src/scene/rib.ts`).

**Sizes and the try-on.** A size grades the dress form and the garment together, around the body
only (`gradeStyle`, `dressForm(girth)`). The try-on (`?body=92-74-100`, bust, waist and hips in
cm, `garments/body.ts`) decouples them: the form takes the visitor's shape and the garment keeps
the size picked, so you see how that size falls on you. Each of the form's capsule levels grows by
the bust's ratio to size S from the bust up and the hips' from the hips down, easing through the
waist's ratio in between (smoothstep), and the shoulders follow the bust. A unit test measures the
result: the form's girth at each level matches the entered measurements. The recommended size is
the smallest whose chart bust and hips cover the body; a garment kind sized as a bottom
(`sizing: 'bottom'`, jeans and the skirt) uses the waist and hips instead, since the bust doesn't reach it
(`SizingRule`), and on the legs form the bust changes nothing. The garment is never shown smaller than
that (`withBody` in state.ts), because a slip smaller than the form starts out inside it, which no
engine recovers from gracefully. A unit test checks that the recommended size clears the form in
every style at the corners of the accepted range (`BODY_LIMITS`, from under XS to XL), and the
physics e2e settles try-on bodies on both engines.

**Comparing engines** (`?compare`) puts a second `Showcase`, the partner, next to the first. Each
`Showcase` keeps its display and garment in a group shifted sideways (±0.55 m, `compareView.ts`).
Engines simulate in that group's space, so neither engine knows it is off center. The picked engine
is on the left; the partner runs `versus` (`?compare=jolt`), picked under "Compare with" in the
menu among the other engines this browser runs, or by default the next one in `ENGINES` (Veil
is compared with NeDO, NeDO and Jolt with Veil). Picking the right one's engine for the left keeps
the pair apart: the right one moves to the next engine. Every
choice (display, size, style, fabric, color, breeze, reset) goes to both. Each stage needs its own
3D display objects, so `main.ts` keeps a second display cache. The grabber picks the nearest cloth
among both, converting the ray into each one's space. The camera backs off until the pair fits
across the screen. A view offset (`setViewOffset`) shifts the image left of the desktop panel
instead of moving the orbit target, so Orbit still turns around the pair. A phone's
open sheet moves the image up and scales it the same way (`viewWindow`). Both depend on the
screen's shape and the panel's share of it, so a resize (a phone turning) refits them at once. If the partner engine
cannot start, comparing turns itself off and says so.

**Comparing sizes** (`?compare=sizes`) uses no partner. The one `Showcase` gets a `Twin`: a
second display (the form graded to the compared size, from the second display cache) and its
garment, 1.1 m along +x on the same stage and **in the same engine**, with the display's colliders
copied there. The pair is framed, tagged and grabbed like two compared engines. A second NeDO world
could not keep up: NeDO needs 120 solver steps per simulated second, one world takes most of this
GPU, and two dropped to 30 fps in 75% slow motion; one world with both cloths runs at 55 to 75
fps in real time. A twin coming or going reloads the engine (engines cannot remove colliders), as a
new display does. `compare` in `AppState` is one choice, `engines`, `sizes`, `fabrics` or `null`, and
`withBody` turns size comparing off when no size is left to compare with.

**Comparing fabrics** (`?fabric=satin&compare=velvet`) uses the same `Twin`, at the same size and on
the same body: engines take the fabric per cloth, so one engine runs both. Garment, style, size,
print, color, breeze and engine are shared; only `versusFabric` (the right one) differs, handed to
the `Showcase` as the look's `twinFabric`. Changing either fabric rebuilds the garments without
reloading the engine.

- *Which fabrics*: `withGarment` keeps the right one another fabric the garment is offered in. When
  it isn't (another garment, or the left one became it), the default takes its place. A garment made
  in one fabric (jeans) turns comparing off.
- *The default* is the fabric that moves most differently from the left one: `src/contrast.ts` ranks
  each fabric by one number, from 0 (denim, holds its shape) to 1 (chiffon, floats), and picks the
  largest gap. Satin starts against denim, denim and cotton against chiffon.
- *Links*: a fabric id in `compare` means fabrics, and the link then always names `fabric` too.
  `?compare=fabrics` asks for the default. Engine ids, `sizes`, a bare `?compare` and unknown values
  mean what they always did.

The breeze (`src/scene/breeze.ts`) is a pure function of time: a horizontal push that gusts on three
incommensurate frequencies and slowly changes heading, mostly across the view and a little away.
One `Breeze` for the whole stage ramps it in and out over 1.5 s and keeps its clock; `main.ts`
advances it once per frame and every `Showcase` hands that same push to its engine with `setWind`,
so compared engines feel the same gust at the same moment, whenever each one loaded. Veil gets the
same breeze as moving air instead (`setAirVelocity`: the heading at a mean 0.85 m/s, gustiness
0.75) and makes its own gusts, so they travel across the cloth and faces turned into the air are
pushed harder. NeDO and Jolt add the push to gravity; NeDO scales it by `WIND_GAIN` (1.8) first, because its air drag would otherwise
make it sway about 40% less than Jolt for the same push (docs/engines.md). It is uniform over the cloth, so it sways and billows the garment
rather than making it flap: real wind pushes harder on faces turned into it (aerodynamic drag),
which NeDO cannot take as input and which we would have to add per vertex in Jolt; Veil does it.

**The wind the visitor sets** (`Wind`: strength and heading, in `AppState` with the `breeze` switch)
scales and turns that same breeze: strength multiplies the push and the air speed alike, 1 being the
breeze as it always was, and heading is where it blows toward, in degrees from above (0 to the right
of a viewer at the front, 90 away from them, 180 left, 270 toward them). The gusts and the wander
stay. A new wind eases in over about 0.4 s, turning the short way, so changing it never jerks
the cloth. The URL names it while it blows: `?breeze`, `?breeze=1.5&wind=90`. Strength runs from 0.4
to 1.5 (`WIND_LIMITS`); the top was measured, see verification.md. Changing the wind skips `change()`
in `main.ts`: it neither drops a held cloth nor waits for a load or a clip.

### Jolt

`jolt-physics/wasm` (single-threaded) with its `.wasm` imported as a Vite `?url` asset, so the 2 MB
binary is a separate file fetched only when Jolt is picked (the default build inlines it as base64).
`createJoltEngine(module)` takes the loaded module, so tests run the real solver in node with the
inlined build. The slip becomes one soft body: rigid stretch and shear, per-fabric bend compliance,
long-range attachments to the pinned strap tops. Why each setting is what it is: docs/engines.md. Grabbing turns a small patch kinematic and moves
it towards the pointer a bounded distance per substep. Jolt soft bodies have no self-collision, so
`selfCollision.ts` adds a vertex-against-vertex pass after each frame's steps (docs/engines.md).

### NeDO weights

The FP16 checkpoint is imported from the `nedo-web-sim` npm package as a Vite asset
(`?url`), so it ships as a separate ~227 KB file fetched only when NeDO is picked. The package's own
`dist/weights/index.js` inlines every checkpoint as base64 (~5 MB of JS); `vite.config.ts` redirects
it to `engines/nedo/weightsModuleStub.ts` so none of that reaches the bundle.

## The engine interface

Engines receive an engine-neutral description and own everything engine-specific:

- **Input:** welded simulation mesh (positions + triangles), pinned vertex indices, a fabric preset id
  and, for a garment worn over another, the room to keep from it (`contact`).
- **Colliders:** plane, sphere and capsule; `addCollider` returns a handle to move it by.
- **Interaction:** grab a surface point and drag it; release.
- **Stepping:** `step(frameDt)`; each engine picks its own substeps.
- **Wind:** `setWind(acceleration)`, a uniform push added to gravity (NeDO `setGravity`, Jolt the
  physics system's gravity).
- **Motion:** `moveCollider(handle, spec)` and `movePins(cloth, positions)`, every frame before
  `step`, move what the cloth hangs on; the engine blends the move across its substeps
  (docs/engines.md, "A form that moves"). `capabilities.maxTurnSpeed` says how fast a form may turn on an engine, 0 if it can't move one.
- **Output:** `addCloth(spec, mesh)` binds the render mesh rather than returning a positions array,
  so GPU engines can copy buffer to buffer (NeDO) while CPU engines write the vertex array (Jolt).
- **Info:** backend (`webgpu` / `wasm` / `js`), required browser feature, capabilities
  (self-collision) and licenses (code, weights, commercial use). The panel shows the weights note
  next to the engine (NeDO: non-commercial research use only).

Known leaks, accepted on purpose:

- Material parameters do not map across engines; each engine has its own preset table per fabric.
- Self-collision support differs; it is declared as a capability and shown in the UI.
- Timing differs: NeDO's CPU snapshot lags a few frames, Jolt's is current.
- Dragging differs: Jolt's long-range constraints stop the fabric from stretching, so a pointer
  further away than the fabric reaches makes the slip swing towards it instead of following it.

## Milestones

0. Scaffold + CI + Pages; `ClothEngine`; NeDO engine; hanging slip nightgown; panel; FPS readout.
1. Jolt engine (single-threaded WASM build, no COOP/COEP headers needed on Pages); per-engine
   fabric presets; automatic fallback to Jolt without WebGPU. It runs on the main thread: one cloth
   of ~2k vertices steps in a few ms, so a worker would add messaging without making it smoother.
   Move it to a worker if a heavier garment or a slow phone shows otherwise.
2. Parametric silhouettes (slip, short sleeve, long V-neck), fabrics (satin, modal, cotton, lace),
   dress form on a turntable, touch controls.
3. XPBD engine on WebGPU (distance, bending, collider contact; optional approximate self-collision).
4. Credits and licenses page, polish.
