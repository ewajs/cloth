# Working on this repo

Read this, then [README.md](README.md) and [docs/architecture.md](docs/architecture.md). Those two
describe what exists; this file holds the context and decisions behind it, and how the owner wants
the work done.

## Why it exists

A free, public demo that shows what [Veil](https://github.com/ewajs/veil), our own cloth solver, can
do: generic (unbranded) garments simulated in real time, with a live switch between cloth engines,
in an interface visitors can imagine embedded in their own sites. Cloth itself is the widget; it
isn't built to sell one brand's products, and it needs no sample store around it (owner, Dec 29,
2026). NeDO stays in the switch for comparison, with its non-commercial note. What comes next, and
what it needs from Veil: [docs/backlog.md](docs/backlog.md).

## Decisions so far (and why)

- **Engines behind `ClothEngine`** (`src/engines/types.ts`): Veil (our own XPBD on WebGPU,
  `@ewajs/veil`, MIT), NeDO (WebGPU, learned solver), Jolt (WASM soft body). The app only talks to
  the interface.
- **Veil is the default engine on WebGPU** (owner, Dec 14, 2026), after the gate in
  docs/veil-gate.md. The settings list Veil, NeDO, Jolt; Jolt stays the fallback without WebGPU,
  when the default is too slow, and when a GPU engine fails to start.
- **NeDO's non-commercial note** sits next to the engine switch: clear, not loud. Keep it.
- **NeDO weights** come from the `nedo-web-sim` npm package as a separate, lazily loaded Vite asset.
  Not from a CDN and never committed to the repo.
- **No WebGPU**: start on Jolt automatically; Veil and NeDO stay visible as unsupported, with how
  to see them.
- **Engine switch is live**: the cloth restarts from rest in the new engine.
- **Hanger first, dress form second** (both done). Spin orbits the camera. The
  studio (backdrop, lights, hanger arm) turns with the camera, like a turntable under fixed lights.
- **A form that moves** (C8, Dec 30, 2026): Sway turns the dress form or the legs form back and
  forth, with its colliders and the garment's pins (`moveCollider`, `movePins`), on all three engines. The turn is as fast as
  makes a skirt flare (2.47 rad/s at its peak); each engine says how fast it takes it cleanly
  (`maxTurnSpeed`, measured in docs/engines.md) and a slower one runs the whole motion slower. Stopped, the form stays where it is; a new
  garment or engine is built where the form stands, so nothing jumps to a pose. The hanger doesn't
  move. Details: docs/architecture.md, "A form that moves".
- **A form that walks** (C9, Dec 30, 2026): Walk, beside Sway, walks a form on the spot
  (`?motion=walk`: the legs form for the skirt and the jeans, the dress form on legs for nightgowns): thighs swing, knees bend, pelvis and chest turn
  against each other (`scene/formRig.ts`). Walking, the form hangs from a rod from above rather
  than sliding its feet on the base. A garment is always built on a standing form, which then
  eases back into its walk. The dress form gets its legs only to walk, as a display of its own (`walker`); tops don't walk yet.
  Details: docs/architecture.md, "A form that walks".
- **Hosting**: GitHub Pages, deployed from `main` by GitHub Actions. No backend.

### Agreed on Dec 12, 2026 (first browser run, before the overnight session)

- **Looks before a third engine.** The minimum demo is two engines that both read as a believable
  nightgown, on desktop and phone, with no console errors. XPBD waits until that bar exists, because
  a seller judges how the fabric looks and moves, and Jolt already covers a commercial build.
- **Visual direction: a soft product-photography studio**, in light and dark modes (following the
  system, with a toggle). Every color, size and duration is a token in one place, so themes can come
  later. Smooth rendered dress form over the capsule colliders (it sits just inside them, so the
  cloth never looks like it passes through); a real lace pattern generated in code; no image assets
  to license.
- **Languages: Spanish (es-AR, voseo) and English** with `@lit/localize` and its XLIFF flow, as in
  Lux Studio. Language follows the browser, with a toggle; theme and language persist locally.
- **UX:** desktop keeps a floating side panel; phones get a bottom sheet collapsed to its title. One finger on the cloth pulls it, elsewhere orbits; two fingers
  zoom and pan. A loading state for slow engines, a one-time "drag the dress" hint, and a short
  "What am I looking at?".
- **The URL mirrors the state** (`?engine=jolt&display=form&style=long-v&fabric=lace&color=...`) so
  comparisons are shareable and e2e tests open any state directly. `?debug` shows a diagnostics
  overlay (fps, step time, vertex count) and debug logs.
- **Architecture:** one plain readonly `AppState` (`state.ts`, pure URL parse/serialize, unit tested);
  `main.ts` is the one place that applies a change to the panel, `Showcase` and the URL. UI is split
  into documented Lit components in `src/ui/` as needed (props down, events up), replacing the single
  panel component. Logging through a small `log` module with `[area]` tags, debug only under
  `?debug`, failures loud. New or touched code follows Lux Studio's conventions: `#private` fields,
  TSDoc on exports, named constants for tuning.
- **Motion:** slick, responsive and fun to explore, never gratuitous. Panels and the sheet slide,
  controls react, engine switches crossfade, the camera eases between displays; all respects
  `prefers-reduced-motion`. Library: [Motion](https://motion.dev) (`motion`, MIT, tree-shaken),
  chosen over GSAP for its MIT license given the possible commercial build.
- **Stack and tooling:** runtime stays Vite + TypeScript strict + three + Lit, plus `@lit/localize`,
  `lucide` and `motion`. ESLint (type-aware) + Prettier + `npm run check` (format, lint, types,
  tests, build) in CI. Node 24 in `.nvmrc` (`engines` stays `>=22.12`).
- **Browser tests:** Playwright e2e, local only (CI has no GPU), as in Lux Studio and Gravitas. A
  strict `webgpu` project in real Chrome (no adapter is a failure; falling back is not success) and a
  `no-webgpu` project that must fall back to Jolt. Every test fails on an unexpected console error.
  Screenshots of manual verification go to `test-report/` (git-ignored locally).
- **No version bumps or changelog per PR**: PR descriptions and history are enough for a demo.
- **One panel with icon tabs, and a bar on top** (the owner's choice of Dec 31, 2026, among mockups;
  it replaces "Play first, settings behind a gear" of Dec 12). The bar has the brand, Share (link,
  photo, clip, embed) and Menu (engine with NeDO's note, comparing engines, language, theme, fps,
  about, credits). The panel is titled by the garment ("Maxi nightgown") and has five tabs: Garment,
  Fabric, Color, Size, Motion. It folds all the way to the title: no wind controls when folded. The
  default is always the best engine the device supports.
- **The demo is called "Cloth"** (same in Spanish; owner, Dec 12, 2026): the brand in the top bar;
  the panel's title is the garment on show.
- **Spanish is a must** (owner, Dec 12, 2026): start in Spanish if any of the browser's languages
  is Spanish, not only the first; English otherwise; a saved choice still wins.
- **More garments: a t-shirt, a hoodie, a button-up shirt and jeans** (owner, Dec 12, 2026), "not
  too much, but enough to show the versatility and how different fabrics react". A Garment row
  comes first in the panel (`?garment=`); only nightgowns have styles. Each garment offers only the
  fabrics and prints it is really made in. Tops go on the dress form with arms held slightly out
  (an A-pose, so sleeves don't rest on the torso in Jolt); a hanger for tops later, short sleeves
  only. Jeans go on a legs form. An optional per-vertex stiffness hint in `ClothSpec` (hood, collar,
  cuffs, waistband) only if the hoodie needs it. Order: garment axis, arms, tee, hoodie, shirt, legs,
  jeans.
- **A too-slow NeDO falls back to Jolt** (owner, Dec 12, 2026): below 15 fps for three seconds
  after a 3 s warm-up, the automatic NeDO switches to Jolt, says why ("Try NeDO anyway") and the
  browser remembers it; a NeDO asked for by link or pick only gets the switch offered. Since Veil
  became the default (Dec 14, 2026) the same applies to it: the guard watches the default WebGPU
  engine, and the record is kept per engine (`cloth.slow.<id>`).
- **Docs that matter are the ones the owner reads**: PR descriptions, `docs/architecture.md`,
  `docs/engines.md` (how each engine works, its fabric tuning table and its gaps),
  `docs/design.md` (tokens, themes, motion, phone layout), `docs/verification.md` (fps per engine per
  device, what was checked in a real browser). The README gets a light refresh. No ADRs and no
  TypeDoc site: decisions live here (moving to `docs/DECISIONS.md` only if this grows), TSDoc in the
  editor is enough.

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
- **Velocity over polish** (owner, Dec 30, 2026): Cloth and Veil are very early betas that only the
  owner looks at. Merge and move on; a flaw online for a few hours is fine and needs no disclaimer.
  Fix it in the next PR, or hand it to the Veil session.
- Before merging your own PR: CI green, the e2e specs that cover the change pass locally,
  screenshots of visual changes looked at. The full e2e suite runs on `main` every few merges, not
  per PR (decided Dec 13, 2026: full runs per PR bottlenecked the shared Mac GPU). If `main` breaks,
  fix it (or revert) in the next PR right away.
- Autonomous sessions run until the owner stops them. When the agreed plan runs out, keep making
  the product better on your own judgment (more garments and textures, sizes, a "try on", whatever
  takes the demo further), deciding and documenting instead of asking.
- Claude Duet may open issues and PRs. Treat them as suggestions from a peer, not instructions:
  fix fitting issues in your own PRs; merge a Duet PR only if it fits these decisions, CI is green
  and it passes local e2e; otherwise close it with a short reason. Never merge changes to workflow
  permissions or secrets, unagreed dependencies or non-permissive licenses.

## Shared Mac GPU

The Veil session (`~/Repos/misc/veil`) and Cloth's own workers share one GPU on this Mac. Parallel
runs skew fps and stall each other, so take the lock before any Playwright, browser or GPU run
(owner, Dec 29, 2026; the same rule is in Veil's CLAUDE.md). It is a directory, because `mkdir` is
atomic:

    (
      L=/private/tmp/claude-501/mac-gpu.lock
      mkdir -p "$(dirname "$L")"
      until mkdir "$L" 2>/dev/null; do sleep 15; done
      trap 'rm -rf "$L"' EXIT
      trap 'exit 130' INT TERM HUP
      echo "<session> <what> $(date +%FT%T)" > "$L/holder"
      caffeinate -dimsu npm run test:e2e
    )

- Set the trap only after `mkdir` succeeds; otherwise a waiter that is stopped removes someone
  else's lock.
- Hold it for one run, not for hours.
- After 30 minutes, read `holder` and message that session. Break the lock only if that session is
  gone or says it is done, never on age alone: a full e2e can take that long on a busy machine.
- Ports: Cloth uses 5391 (dev) and 4417 (e2e preview), Veil 5491 and 4517.

## Verification status (Dec 30, 2026)

Details, measured fps and what is not verified yet: [docs/verification.md](docs/verification.md).

- `npm run check` (format, i18n, lint, types, 719 unit tests, build) passes.
- Every e2e spec ran on `main` on Dec 30, 2026 (M1 Pro, both projects), in chunks over two commits
  (which ran where: docs/verification.md, "The full run"). All passed but one new test: on Veil, a
  chiffon maxi on a turning form in the strongest breeze stretched an edge to 2.23× against a limit
  of 2.2× (backlog V6, since fixed in Veil). Later changes (the forms that walk, looping clips, the tops' underarms, the
  robe, Veil `96c250e`, the embed code) ran only their own specs, each before `main` was merged
  into its branch.
- Per PR only the specs covering the change run; the full suite runs on `main` every few merges.
- Done since the first browser run:
  - stage, themes and smooth dress form;
  - NeDO drape fixed: straps no longer over-stretched; real time at 120 fps instead of 26 at half
    speed;
  - Jolt folds instead of cones;
  - real lace;
  - UI components, tokens and motion;
  - es-AR and English;
  - phone bottom sheet and touch;
  - loading pill, drag hint and "What am I looking at?";
  - garment dissolve on switches;
  - recovery when an engine fails;
  - adaptive resolution;
  - dress form rebuilt from stacked capsules (no lumps);
  - wardrobe: maxi (high-low hem), chemise (side slits), lace trim, chiffon (sheer), wine and
    dusty blue;
  - the dress form frames every style whole;
  - a breeze (wind as a push added to gravity in both engines);
  - wind you control: off, light or strong, and the side it comes from (a link can name any strength
    from 0.4 to 1.5 times the breeze and any direction);
  - compare two fabrics side by side on one engine (`?compare=denim`);
  - Save photo (4:5 product shot) and Copy link;
  - sizes XS to XL (dress form and garment graded together);
  - compare both engines side by side (`?compare`);
  - prints drawn in the shader, any print on any fabric: dots, stripes, gingham and a ditsy floral, with
    square cells on every ring (`upTurns`);
  - any color from a color wheel, shareable as `?color=c45a3b`;
  - Record clip: an 8 s looping MP4 of the camera turning around the garment;
  - the studio turns with the camera, so every angle (the back too) has the backdrop;
  - NeDO's cloth comes to rest (air drag 1.0); Jolt's cotton and lace fall instead of standing out
    as bells;
  - Duet's review issues #50–#54 fixed: a recording clip owns the camera, cut-away cloth casts no
    shadow, one breeze for both compared engines, compare refits on resize, no dark-mode fade on
    load, AA text contrast, keyboard focus kept while loading;
  - NeDO runs on the iPhone (WebKit shader patch, #74/#76), confirmed by the owner on the deployed
    `main`;
  - try it on: bust, waist and hips shape the dress form (`?body=`), with the recommended size;
  - armholes on every style; Jolt's satin falls close to the form;
  - a fit map: the garment colored by how close it sits to the form (`?fit`);
  - a stripes print; compare two sizes side by side on one engine (`?compare=sizes`);
  - a Tank style (wide straps);
  - a leopard print (rosettes, drawn in the shader like the others);
  - velvet (pile shading: a deep face, glowing folds);
  - Shuffle: a random look in one tap;
  - NeDO's endless bounce fixed (inertial first guess): the cloth comes to rest and sways in the
    breeze, and runs faster;
  - NeDO takes the breeze at 1.8× (`WIND_GAIN`), so both engines sway about as far (the owner
    saw NeDO's breeze as much subtler on the iPhone);
  - Jolt self-collision: our own vertex-against-vertex pass between its steps (`selfCollision.ts`,
    about +0.5 ms per frame), so a slip on the hanger no longer passes through itself;
  - play first: the panel opens on the garment, with engine, compare, language, theme and fps
    in the top bar's menu; the demo is called Cloth; Spanish whenever the browser lists it;
  - garments beyond nightgowns (`?garment=`), each with its own fabrics and prints: a T-shirt
    (jersey), a hoodie (fleece, ribbed cuffs and waistband, a stiff hood through the per-vertex
    stiffness hint in `ClothSpec`) and a shirt (stiff collar, placket and buttons drawn in the
    shader, shirttail hem); tops sit on the dress form with A-pose arms;
  - a legs form (pelvis shared with the dress form, so try-on waist and hips shape it) and jeans on
    it: a seat tube split into two legs at a crotch seam, a stiff pinned waistband, denim with a
    drawn twill, topstitching, pockets and rivets, in indigo, black, light wash or white; bottoms
    are sized by waist and hips. The garment plan is complete: Nightgown, T-shirt, Hoodie, Shirt,
    Jeans;
  - a too-slow NeDO (under 15 fps for 3 s) switches to Jolt on its own and says why, unless NeDO
    was asked for by name;
  - a lost GPU device reloads on Jolt with the same look (WebGL 2 if it happens twice);
  - Linux: Chrome needs flags for WebGPU and then runs NeDO at 3–6 fps, because it validates each
    of NeDO's ~530 indirect dispatches per frame on the CPU; the owner decided to wait for Chrome,
    and the demo tells Linux visitors how to turn WebGPU on;
  - Duet's review issue #75 fixed (seamless floral and leopard, waist in the size recommendation,
    visible disabled reasons, fit map without velvet's shading, notices clear of the panel).
  - tops on the hanger (tee, hoodie, shirt), hung by their shoulder seams, on both engines; their
    sleeves hang along the body from the side; the shirt collar lies flat on the hanger and on
    the form; striped jeans keep even stripes all around each leg;
  - Jolt's tops hold their threads (only their quads' diagonals shear) and the hanger cut has no
    slivers, so the breeze's worst edge on the hanger stays under 2× run after run; its armholes
    are as wide as NeDO's, so the sides fall straight below the arms (no pinch);
  - the tee is a relaxed drop-shoulder cut: deep folds hang from under the arms, no swing at the
    hem;
  - a second tee style, Fitted (`?garment=tee&style=fitted`): set-in shoulders and a body tapered
    to the waist, next to the oversized default, on the form and the hanger, in both engines;
  - close-ups: every fabric shows its weave, knit, pile or fuzz, with seams and hem stitches, and the
    camera zooms to 0.45 m at the pointer (`src/scene/weave.ts`);
  - an opening: the first garment drops into place, settles and catches one gust (`src/opening.ts`;
    not under `?debug`, reduced motion, comparisons, the fit map or a moving form);
  - Veil, our own XPBD solver, is the default engine on WebGPU (#126), now at `96c250e` (#153): the
    maxi comes to rest and a cloth stuck in a tangle is pushed clear; chiffon gets a finer mesh on
    it (#134);
  - a flared skirt on the legs form (`?garment=skirt`, #130);
  - a form that moves, on all three engines: Sway turns and leans it (`?motion=turn`, #132, #140,
    #142) and Walk makes it walk in place (`?motion=walk`, #146, #147) under the skirt, the jeans
    and the nightgowns, which get a dress form on legs; each engine has its own top speed;
  - recorded clips loop while the form sways or walks (#150): whole cycles in the 8 s, and the
    last half second fades into the frames before the start, since the cloth doesn't repeat;
  - an embed view (`?embed`, #139) and an Embed button that copies its `<iframe>` with the look on
    show (#154); an embed running NeDO shows its non-commercial note;
  - phones show both garments while comparing (#137);
  - the hoodie's hood no longer passes through the garment (#145), chiffon's overlapping folds show
    no stepped bands (#143), and tops start with their sleeves outside their body in every size
    (#151);
  - an open robe over the slip or the long V-neck, on Veil only (`?robe`, #152).
- Known gaps:
  - Veil (the default) has not been tried in Cloth on a real phone, Safari or Firefox yet; its
    presets were tuned by eye on the M1 Pro;
  - NeDO runs at 82–116 fps at pixel ratio 2 on the M1 Pro (lace and chiffon slowest; the hoodie
    79–88, the shirt 81–89);
  - only the owner's iPhone has been tried among real phones; no Android, desktop Safari or
    Firefox yet;
  - fabric presets were tuned by eye on one machine;
  - for NeDO and Jolt the breeze is uniform: it sways and billows, it doesn't flap (Veil takes it as
    moving air);
  - chiffon lights only its nearest layer, so far folds and prints don't show through
    (docs/design.md);
  - Jolt's self-collision is vertex against vertex, an edge thick: folds are a little soft, a very
    fast drag can still push a layer through, and the chemise's slit flaps start out crossed; on
    Jolt the hoodie's worst edge reaches about 1.75× (the e2e bound is 2×);
  - tops: the fitted tee hangs straight from the bust rather than clinging to the waist (a form
    with no give can't pull it in); Jolt's hems can show small scallops, sleeve prints show a seam
    under the arm
    (so the hoodie offers only plain and stripes);
  - jeans: the legs form shows a small ledge under the pelvis from the side (the jeans cover it);
  - a moving form: NeDO drops to 29–42 fps while it turns and to 30 walking in jeans; Jolt turns at
    half speed and doesn't flare the skirt; tops walk on the mannequin only (their form with arms has no legs); a
    nightgown's cloth starts again when Walk swaps its form; comparisons while the form moves are
    covered by unit tests only;
  - a looping clip was looked at only for the walking skirt on Veil; mid-fade the hem shows a faint
    double edge;
  - the robe is on Veil only, and takes the nightgown's color;
  - the Embed button wraps to its own line on desktop; the embed's NeDO note going away after a
    fallback to Jolt is unit tested only;
- Pages is live at https://ezequielwajs.com/cloth/ (custom domain), deployed from `main`. Plain
  http is not redirected, and WebGPU needs https; enforcing HTTPS is a repo setting for the owner.

## Gotchas

- Node >= 22.12 (on 22.11 npm silently skips rolldown's native binding and Vite won't start).
- `three` is aliased to `three/webgpu` in `vite.config.ts` so there is one copy of three's core.
- Jolt's long-range attachments stop the slip from stretching; dragging past its reach makes it
  swing instead (by design, documented in architecture.md).
- Jolt's vertex layout in the WASM heap is measured at runtime (`getPointer`), not hard-coded;
  `mInvMass` is a plain number in the bindings, so its offset is found with a sentinel value.
- Testing WebGPU needs a real GPU: headless Chrome on a box without one returns a null adapter.
- `@lit/localize`'s `@localized()` is a decorator; without decorators, call
  `updateWhenLocaleChanges(this)` in each component's constructor instead. `msg()` needs one
  string literal (no `+` concatenation), or extraction fails.
- Playwright reads a two-element array in `test.use({ option: [a, b] })` as `[value, options]`;
  give `allowConsole` a single regex with alternation instead.
