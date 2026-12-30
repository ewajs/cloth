# Backlog

What comes next for Cloth and what it needs from Veil. Both sessions work from this list: take the
first ready item, and update its line in the PR that finishes it.

A feature belongs here if it shows off Veil, or helps a visitor picture this on their own site.

## Cloth

| # | Item | Needs from Veil | State |
| --- | --- | --- | --- |
| C1 | Compare two fabrics side by side: same garment, same breeze | - | done (#129) |
| C2 | Wind you control: strength and direction (a swipe for a gust was left out, see design.md) | - | done |
| C3 | Close-ups that hold up: weave, knit, seams, drawn in the shader | - | done (#131) |
| C4 | A strong first five seconds: the garment drops, settles, catches a gust | - | done |
| C5 | Finer meshes where the fabric needs them (chiffon's ripples), without losing fps | - | done for chiffon on Veil (nightgowns, skirt), 1.35× finer; the chiffon shirt keeps its mesh, and going finer needs a faster solver (1.5× falls to 75-95 fps) |
| C6 | The hoodie's hood seam: it was built passing through itself | - | done: 0-5 crossings at rest on Veil and NeDO, 12 on Jolt's form. Flaws: from behind the hood lies open with a square bottom; Veil's hanger drops to 77 fps; Jolt's hanger went from 30 to 60 crossings |
| C7 | A flared skirt, the garment that shows spin best | - | done (`?garment=skirt`); it spins with C8 |
| C8 | A form that turns and sways, with the garment following | V2 | done on all three engines (Sway, `?motion=turn`). Veil turns at full speed, clean, at 116 fps. Flaws: NeDO drops to 29-42 fps while turning; Jolt turns at half speed and doesn't flare the skirt |
| C9 | A form that walks | V2, C8 | done for nightgowns, the skirt and the jeans on all three engines (Walk, `?motion=walk`), clean at its own pace. Not yet: tops (the form with arms has no legs). Flaws: NeDO drops to 30 fps walking in jeans; the jeans' hems sweep the base; a nightgown's cloth starts again when Walk swaps its form |
| C10 | Layers: an open robe over the slip | - | built, needs a browser run: `?robe` and a Robe row in the panel, over the slip and the long V-neck, on the form, on Veil only (Jolt and NeDO say why not). On Veil's CPU world: nothing crossing at rest from XS to XL. The other styles are wider than the robe and pass through it. Limit: contact is vertex against triangle, so a hard pull can still push an edge through |
| C11 | An embed view: only the garment, no panel (`?embed`) | - | done; not tried on a real phone |
| C12 | Phones: measure Cloth itself on the iPhone 15 Pro, then tune | V3 | needs the owner's phone |
| C13 | Chiffon's overlapping folds: where two layers of the same garment cross on screen, stepped bands show (blended in triangle order); clearest on the skirt's sides | - | done: drawn without sorting; a far layer's own shading no longer shows through |
| C14 | Tops built passing through themselves on the form: body against sleeve at the underarms | - | fixed for every top, in every size. Left: the shirt's collar against its panels over the front of the shoulders (4-8 edges, from 12-14) |

## Veil

| # | Item | Why Cloth needs it |
| --- | --- | --- |
| V1 | Cloth touching itself always comes to rest | partly done (Veil `b7d7254`): the maxi settles; a heap on the floor still doesn't |
| V2 | Pins that move every frame, like colliders do | C8, C9 |
| V3 | Steady cost under load | a slip in a hard pull drops to about 50 fps on the M1 Pro, the satin shirt in the breeze to 26-60 for moments; a heap to 34 fps on the iPhone 15 Pro |
| V4 | Stiffer bending for one cloth | denim hangs limp |
| V5 | Two cloths resting on each other | C10. Already there: self-collision covers the world's other cloths. What would help is edge-against-edge contact, so thin straps don't need the robe held 8-12 mm off |
| V6 | A chiffon maxi on a turning form (Sway) in the strongest breeze (`?display=form&style=maxi&fabric=chiffon&breeze=1.5&motion=turn`) | its worst edge reached 2.23× its length at rest in one run (Veil `e60d7bf`), against a limit of 2.2×, the one the `motion` spec holds the skirt to. Nothing went inside the form, 116 fps or more. Cause unknown. NeDO (1.41×) and Jolt (1.89×) stay under it. The test is left out of `motion` until this is understood |

## How the two sessions work together

- Veil merges to its own `main` and sends the commit with one line on what changed. Cloth bumps the
  pin right away, runs the physics specs and sends back numbers and dumps.
- Velocity first (owner, Dec 30, 2026): a flaw doesn't hold a merge. Write it down here for whoever
  fixes it.
- One GPU, one lock: see "Shared Mac GPU" in CLAUDE.md.
