# Backlog

What comes next for Cloth and what it needs from Veil. Both sessions work from this list: take the
first ready item, and update its line in the PR that finishes it.

A feature belongs here if it shows off Veil, or helps a visitor picture this on their own site.

## Cloth

| # | Item | Needs from Veil | State |
| --- | --- | --- | --- |
| C1 | Compare two fabrics side by side: same garment, same breeze | - | done (#129) |
| C2 | Wind you control: strength and direction (a swipe for a gust was left out, see design.md) | - | done (#133); since C21, chips instead of a slider and a dial |
| C3 | Close-ups that hold up: weave, knit, seams, drawn in the shader | - | done (#131) |
| C4 | A strong first five seconds: the garment drops, settles, catches a gust | - | done (#141) |
| C5 | Finer meshes where the fabric needs them (chiffon's ripples), without losing fps | - | done for chiffon on Veil (nightgowns, skirt), 1.35× finer; the chiffon shirt keeps its mesh, and going finer needs a faster solver (1.5× falls to 75-95 fps) |
| C6 | The hoodie's hood seam: it was built passing through itself | - | done: 0-5 crossings at rest on Veil and NeDO, 12 on Jolt's form. Then rebuilt as the pouch a pushed-back hood is (`hood.ts`): from behind it shows its outside, round. Flaws: on the hanger its front corners stand up in points; on Jolt 60 crossings there and 77-88 on the form, hidden under it |
| C7 | A flared skirt, the garment that shows spin best | - | done (`?garment=skirt`); it spins with C8 |
| C8 | A form that turns and sways, with the garment following | V2 | done on all three engines (Sway, `?motion=turn`). Veil turns at full speed, clean, at 116 fps. Flaws: NeDO drops to 29-42 fps while turning; Jolt turns at half speed and doesn't flare the skirt |
| C9 | A form that walks | V2, C8 | done for nightgowns, the skirt and the jeans on all three engines (Walk, `?motion=walk`), clean at its own pace. Tops walk on the mannequin (C20). Flaws: NeDO drops to 30 fps walking in jeans; the jeans' hems sweep the base; a nightgown's cloth starts again when Walk swaps its form |
| C10 | Layers: an open robe over the slip | - | done on Veil (`?robe`, a Robe row): over the slip and the long V-neck, on the form; nothing passes through at rest, in the breeze, in Sway or after a pull. Jolt and NeDO say why they don't offer it. Flaws: its color is automatic (indigo or ivory, whichever contrasts more), with no control of its own; the other styles are wider than it and don't offer it; XL over the long V-neck runs at 92 fps; satin puckers behind the neck; a hard pull stretches the pulled edge to 4.8× while held |
| C11 | An embed view: only the garment, no panel (`?embed`) | - | done (#139), with its code one tap away (C16); not tried on a real phone |
| C12 | Phones: measure Cloth itself on the iPhone 15 Pro, then tune | V3 | needs the owner's phone |
| C13 | Chiffon's overlapping folds: where two layers of the same garment cross on screen, stepped bands show (blended in triangle order); clearest on the skirt's sides | - | done: drawn without sorting; a far layer's own shading no longer shows through |
| C14 | Tops built passing through themselves on the form: body against sleeve at the underarms | - | fixed for every top, in every size. Left: the shirt's collar against its panels over the front of the shoulders (4-8 edges, from 12-14) |
| C15 | Recorded clips loop while the form sways or walks | C8, C9 | done: the motion eases to a pace of whole cycles in the clip, the cloth settles in it, then recording starts; the cloth doesn't repeat (24 mm mean off its first frame on Veil's walking skirt), so the last half second fades into the frames before the start (#150). Flaws: mid-fade the hem shows a faint double edge; looked at only for the walking skirt on Veil, not the sway, NeDO, Jolt or a phone |
| C16 | Copy the code to embed what is on show (an `<iframe>` with `?embed` and the look) | C11 | done: an Embed button next to Link; leaves out the engine, comparisons and the fit map. An embed running NeDO (`engine=nedo` added by hand) shows its non-commercial note in a small line at the bottom corner (#154). Flaws: on desktop the button wraps to its own line; the note going away after a fallback to Jolt is unit tested only |
| C17 | A skirt blown back through the dress form's pole | - | done on every engine: the pole is a collider, wide enough that no edge of any nightgown lets it through (43 mm since Dec 31; at 25 mm the satin maxi's hem still did) |
| C18 | Thin pale lines along some fold edges of the satin skirts | - | done for every fabric on every engine: along a fold's crest the smoothed normal turns away from the eye, where three's sheen is brightest under the key light. The sheen now eases out as the cloth turns edge-on (`sheenOffTheEdge` in `garmentMesh.ts`) |
| C19 | The chiffon shirt, size XS, on the hanger in the breeze (Veil): its worst edge passes the test's limit now and then | - | 2.41 against 2 in one run of four with the pole, none of three on main before it; the hanger's colliders are the same in both, so it is probably not the pole. Limit left alone |
| C20 | A whole-body mannequin that stands, sways and walks, wearing every garment | C8, C9 | done (`?display=mannequin`, 52 capsules), measured on Veil in every garment and on Jolt and NeDO in the slip, the skirt, the jeans and the tee (see verification.md): every garment, standing, Sway and Walk without rebuilding it (the robe comes off to walk); garments are built around arms 35 degrees out, which then come down to 20 (29 under the hoodie's sleeves, 27.5 under the robe's); walking, a foot is always flat on the floor; clean, 120 fps standing, 104-110 walking. Walk on a top moves it to the mannequin. Reset, photo, fit map and embed checked. Not yet: a clip on it; the babydoll, hoodie, shirt and robe on Jolt and NeDO. Comparing two sizes or fabrics leaves it for the garment's plain form, and the panel says so (two mannequins are 104 capsules, a Veil world holds 64). Its head has a skull and a jaw in profile (still no face) on a neck that leans into it. It is drawn as one skin: shoulders run into the arms and hips into the thighs. From the side its chest stands forward, its back curves and its seat and calves are back. It stands at ease: elbows bent, weight on one leg, feet turned out. Its shoulders slope from the neck to the arms. Flaws: the babydoll's sides hang behind the lowered arms; jeans' hems stack on the feet walking; walking on Veil, the tee catches on itself now and then since its shoulders were recut (its spec fails about one run in five, before this figure too); the oversized tee is a wide box that stands off the hips (its cut, 43 cm across on a 34 cm body, the same on the dress form; lowering the arms to 20 degrees helps a little); the robe's own cloth was not measured, only looked at; on Jolt the skirt and the tee cross themselves and the jeans dip 11 mm into a leg mid-stride; on NeDO the shoulders show through the tee's seams and it runs at 44-60 fps walking in the skirt and jeans |
| C21 | One panel with icon tabs, and a bar on top with the brand, Share and Menu | - | done: Sway and Walk are always in view in the Motion tab; on phones the garment is framed above the open sheet. Not tried on a real phone |
| C22 | Satin that looks like satin, not latex | - | done on every engine: the highlight takes the cloth's color, stretches along the threads and leaves the folds dark (`shine` in `fabrics.ts`, see design.md). Flaws: the highlight shows small dents in the cloth over the slip's hip, clearest in ivory |

## Veil

| # | Item | Why Cloth needs it |
| --- | --- | --- |
| V1 | Cloth touching itself always comes to rest | partly done (Veil `b7d7254`): the maxi settles; a heap on the floor still doesn't. Held cloth goes still since `c8fcd75`, but sleeves tear off if the mannequin sways meanwhile |
| V2 | Pins that move every frame, like colliders do | C8, C9 |
| V3 | Steady cost under load | a slip in a hard pull drops to about 50 fps on the M1 Pro, the satin shirt in the breeze fell to 26-60 for moments on older pins (lowest 107 on `1629991`); a heap to 34 fps on the iPhone 15 Pro |
| V4 | Stiffer bending for one cloth | denim hangs limp |
| V5 | Two cloths resting on each other | C10. Already there: self-collision covers the world's other cloths. What would help is edge-against-edge contact, so thin straps don't need the robe held 8-12 mm off |
| V6 | A chiffon nightgown on a turning form (Sway) in the breeze rode up around the neck | done (Veil `61d6d4e`: a turning capsule carries the cloth around). In the strongest breeze the maxi's neckline now rides up 1.2 cm instead of 7, and its worst edge is 1.47× instead of 1.96×. The neckline still lags the form by 35-50 degrees. `motion` checks it on every engine |

## How the two sessions work together

- Veil merges to its own `main` and sends the commit with one line on what changed. Cloth bumps the
  pin right away, runs the physics specs and sends back numbers and dumps.
- Velocity first (owner, Dec 30, 2026): a flaw doesn't hold a merge. Write it down here for whoever
  fixes it.
- One GPU, one lock: see "Shared Mac GPU" in CLAUDE.md.
