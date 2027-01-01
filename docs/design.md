# Design

How the demo looks and moves, and why. The goal is a soft product-photography studio: the garment is
the subject, everything else is quiet. Values live in code as named constants (stage) and CSS tokens
(UI); this page explains them so they can be tuned with intent.

## Stage (`src/scene/studio.ts`)

- **Seamless backdrop (cyclorama).** The floor curves up into a wall behind the garment (a quarter
  circle cove, 1.4 m radius), so there is no horizon line, as in a photo studio. Fog matching the
  background hides the backdrop's far edges.
- **The studio turns with the camera.** The backdrop, the key, rim and pool lights (and the
  hanger's arm) turn about the stage to face the camera wherever it orbits (`Studio.face`), as if
  the garment stood on a turntable under fixed studio lights. So Spin, orbiting by hand and Record
  clip show the sides and back against the same backdrop and light as the front, instead of the
  backdrop's edge and a bare wall. The shadow keeps falling back and to the left. At the starting
  angle nothing moves, so the default view is unchanged.
- **Light and dark looks.** Same lights, different backdrop and environment strength:

  | | Background | Backdrop | Environment |
  | --- | --- | --- | --- |
  | Light | `#b9b5b0` | `#c4c0ba` | 0.3 |
  | Dark | `#0f0e12` | `#1a191e` | 0.2 |

  The light backdrop is a **mid warm grey on purpose**: on a near-white backdrop ivory and champagne
  washed out. The theme follows the system (`prefers-color-scheme`) unless the visitor picks one;
  the choice is stored on the device (`src/theme.ts`).
- **Lights.**
  - Key: warm directional light from the front right, the only shadow caster. Its shadow camera is
    fitted to the stage with a normal bias so single-layer cloth does not shadow itself in stripes.
  - Rim: cool light from behind on the left, to separate the garment from the backdrop.
  - Pool: a soft spotlight on the wall behind the garment, as in a studio portrait.
  - Fill: a dim hemisphere light and a room environment map (`RoomEnvironment`), which gives satin
    something to reflect.
- **Tone mapping: Khronos PBR Neutral**, which keeps fabric colors close to their swatches (ACES
  shifted and desaturated them).

## Displays

- **Hanger** on a display arm coming out of the backdrop wall, so it does not float. The arm turns
  with the studio about the hook, so it always runs back into the wall.
  Tops (tee, hoodie, shirt) hang on it by their shoulder seams, cut flatter than on the form so they
  read as a garment on a hanger, not a body; sleeves fall straight down the sides.
- **Dress form.** The colliders are capsules, because every engine supports them. The body is a
  stack of **horizontal** capsules 4 cm apart, one per level of a size S profile (`PROFILE` in
  `src/scene/dressForm.ts`: half-width, half-depth and forward lean at each height). Each capsule's
  cross-section is a stadium as wide and deep as the body there, plus a neck and a shoulder
  capsule. An earlier version used vertical capsule pairs. Their round ends bulged where bust,
  waist and hips met, and two side-by-side circles gave a figure-eight cross-section: the form
  looked lumpy.
- What is drawn is a smooth torso fitted **inside** the capsules (`src/scene/formSurface.ts`):
  - for each height and angle, march inwards until inside a capsule;
  - smooth over neighbouring heights and angles;
  - pull in by 5 mm, then clamp to the capsules. Clamping after the inset irons out the ~2 mm
    valleys between stacked capsules, which otherwise shade as horizontal ridges. 5 mm, not 3: cloth only
    collides at its vertices, so between them it sags a few millimeters over the shoulders, and at
    3 mm the form showed through the hoodie's neckline there.

  A unit test checks the drawn surface never pokes out of the colliders, so cloth resting on them
  never looks sunk into the form. The torso is jersey-covered, with a turned wooden neck cap, a
  metal pole and a base. For tops the form has arms held out in an A-pose, jersey-covered tapered
  limbs rounded at the wrists, like a display mannequin's.
- **Mannequin.** One matte tone on every part, a warm mid taupe (`MANNEQUIN_COLOR` in
  `src/scene/mannequin.ts`, `#94867a`): darker than the dress form's ivory jersey, so ivory and
  white garments read against it, lighter than midnight and wine, and apart from both themes'
  backdrops. Garment colors are untouched.
  It is drawn as **one skin** from the crown to the soles (`src/scene/figure.ts`), not as parts set
  against each other, so the shoulders run down into the arms and the hips into the thighs with no
  seam or step:
  - a few soft solids are described by how far a point is from them (a loft through the torso's
    capsule levels, limbs with a radius that changes along them, ellipsoids for the head and the
    hands), sized from the mannequin's own capsules, so sizes and the try-on shape it;
  - they are joined with fillets (`blend`), wide in the groin and under the arms, narrow where two
    surfaces already run on, or they would swell there;
  - the joined solid is meshed once, in about half a second (`surfaceOf` in
    `src/scene/skinSurface.ts`: one vertex per 8 mm cell of a grid, moved onto the surface);
  - no detail finer than the figure at normal size can show: a hand is a palm, the fingers as one
    curling in, and a thumb; a foot is a heel, an arch, a ball and toes under a narrow ankle;
  - what comes within 1 mm of the capsules' surface is pressed back in, so cloth on it never looks
    sunk in (unit tests, every size).
  One line runs from the neck down the shoulder into the upper arm, with no step or ball at the
  joint. Straps, seams and necklines lie on it.
  From the side it **stands like a figure**, not like a post: the chest forward, the small of the
  back curved in, the seat and the calves back (`POSTURE` in `src/scene/mannequin.ts`, a shift of
  each height forward or back, 2 cm at most). Nothing gets wider or deeper, so every girth is still
  the size table's. Trousers and the skirt are cut around the same line.
  And it **stands at ease**: elbows a little bent, its weight on one leg with that hip up and out,
  the other leg a step to the side with a soft knee, the feet turned out by different amounts. The
  head stays over the standing foot and the chest stays level, so it reads as a person waiting, not
  as a pose. It eases into it as its arms come down, and straightens to walk.
- **Legs form**, for trousers and the skirt: the same jersey from just above the waist to the ankles, the legs a
  little apart, standing on two thin metal rods on a round base (like a shop's pants mannequin).
  The thighs start inside the pelvis with their outer side within the hip line, so the hip flows
  into the thigh with no step. It is framed tall, like the maxi on the dress form.

## Fabrics (`src/fabrics.ts`, `src/scene/garmentMesh.ts`, `src/scene/lace.ts`)

- Physical material with sheen (the soft rim highlight of cloth); roughness and sheen per fabric.
  The sheen eases out where the cloth turns edge-on to the eye (N·V below 0.4), or every sharp fold
  of a shiny fabric gets a thin white line along its crest.
  Nine fabrics: satin, lace trim, chiffon, modal, cotton, jersey, lace and velvet for the
  nightgown; jersey (matte, with a soft broad sheen, like a cotton knit) and cotton for the tee;
  fleece (fully matte with a broad fuzzy sheen) and jersey for the hoodie, plain or striped;
  cotton, satin and chiffon for the shirt, plain, striped or gingham; denim (matte, a dry low sheen)
  for the jeans, plain or striped; satin, chiffon, cotton, jersey and velvet for the skirt, in any
  print and swatch, wine first (ivory on the ivory form hid its folds).
- **Satin's shine** (`src/scene/clothMaterial.ts`; `shine` in `fabrics.ts`). Satin used to look like
  vinyl: a white, sharp-edged reflection of the lamps over evenly lit color. Real satin mirrors
  light inside its dyed threads, so three things set it apart, for satin and for the satin above a
  lace trim:
  - **The highlight has the cloth's color.** `share` of the light is mirrored by the threads and
    taken from what they scatter, which also makes folds turned away from the lamp go dark. Pale
    dyes mirror less, or ivory would look like silver. It is worked out per pixel from the printed
    color, so a print's dots shine in theirs.
  - **It stretches along the threads** (`stretch`, three's anisotropy), so it runs down a slip and
    along a fold instead of showing the lamp's shape. The direction comes from the weave, on the
    skirt from its flat cut; three's own, from the uvs, jumps at the back seam.
  - **A near-black dye still glows**: `gloss` is mirrored however deep the dye is, in its hue.

  It needs no sheen: that only greyed the folds, and cost NeDO a few fps.

  The fit map leaves the color part out, so its colors match the legend.
- **Weaves up close** (`src/scene/weave.ts`; each fabric's `weave` and `hem` in `fabrics.ts`). Zoom
  in and every fabric shows what it is made of, computed in the shader like lace and prints:

  | Fabric | Structure | Threads per turn |
  | --- | --- | --- |
  | Satin, lace trim | long threads up the cloth, tied down every few rows in a staggered order | 1900 |
  | Chiffon | open plain weave: the gaps between threads are more see-through | 1400 |
  | Modal | very fine knit, quiet | 1250 |
  | Cotton | plain weave, each thread over one and under one | 1500 |
  | Velvet | cut pile: fine noise | 1500 |
  | Jersey | stockinette knit: columns of little Vs | 900 |
  | Fleece | brushed fuzz: noise with clumps | 1300 |
  | Denim | plain weave yarns under the twill's ribs | 1300 |
  | Lace | none: its threads are the opacity mask | |

  - Threads are coarser than real ones (a satin has several times more), so that they can be seen
    at the closest zoom.
  - Each structure changes two things: the color a little (1 on average, so nothing darkens as the
    camera leaves) and the **normal**, which leans with the thread's round surface. The second is
    what makes it read as thread: satin's threads lean only sideways, a little and
    smoothly: its highlight is narrow across them, so a sharp lean drew jagged lines.
  - They follow the cloth, on the coordinates prints use (`around`, `upTurns`), an even whole number
    per turn so the weave meets at the back. Pile and fuzz use noise on the rest pose instead.
    The skirt's threads run straight across the flat piece it is cut from, like its prints, so
    they keep their size down to its wide hem and cross the folds on the bias.
  - **Fading:** a structure shows fully at 5 pixels per thread and is gone at 2.4, so it never
    shimmers, and from the default distance the garment looks as it did before. The pixel's size on
    the cloth comes from the distance, the lens and the angle. `fwidth` would be simpler, but it is
    constant over a triangle, so the fade showed the mesh.
  - Noise is the dearest part, so it is only computed where it shows.
- **Seams and hems** (`sewingRelief`, same file): a crease down each side seam, under the arms,
  around the armholes and along the top of a rib band, and a row of stitches (2.2 mm long, 0.8 mm
  apart) along hems and cuffs: two rows 6 mm apart on jersey, as a tee's double needle leaves, one on
  chiffon, modal, cotton and velvet, none on the others. They fade out between 0.3 and 0.8 mm per pixel.
  Jeans draw their own (below). The fit map shows none of this, so its colors match its legend.
- **Zoom:** the camera gets as close as 0.45 m from the point it turns around, and zooming goes to
  the pointer or the pinch, so any part can be looked at. That point stays within 1.2 m of the
  middle of the stage, so the garment can't be lost.
- **Twill** (denim's, `src/scene/denim.ts`):
  - **Ribs:** fine diagonal ribs 3 mm apart, where the weft (35% toward white) shows between the
    warp threads, drawn on the rest pose so they stay on the cloth. They show only up close (they
    fade out between 1.1 and 1.6 m from the camera) and never at grazing angles. Fading them by
    `fwidth` showed hard-edged triangles of ribs, because a derivative is constant over a triangle.
  - **Slub streaks:** faint streaks a centimeter or two apart run down the cloth (±5%), as in a
    ring-spun yarn.
- **Jeans construction** (`jeansShade`, same file), all on the rest pose:
  - **Topstitching:** gold thread (`#c8963e` at 45%, about 1 mm wide):
    - double rows on the waistband, the hem, the front pocket openings (quarter ellipses from the
      band to the side seam), the back yoke (dipping from 4.5 cm below the band at the sides to 8.5
      cm at the center back) and the back patch pockets (narrowing to a point);
    - single rows down the side seams and inseams (where the rest pose crosses z = 0) and the
      center seams above the crotch (x = 0);
    - a J-shaped fly.
  - **Metal:** a brushed steel shank button at the front of the band and copper rivets on the
    pocket openings.
  - **Belt loops:** slightly lighter strips over the band.
  - No arcuate stitching on the back pockets: that design is a trademark.
- **Indigo** (`#2f3e5c`), the deep blue of raw denim, joins the swatches. Jeans come in their own
  four (`GarmentKind.colors`): indigo (the default), midnight for black, dusty blue for a light
  wash, and ivory for white; the other garments offer every swatch, indigo included.
- **Placket** (the shirt's, `src/scene/placket.ts`): two stitch lines 3.2 cm apart down the front,
  30% darker than the cloth and under 2 mm wide, antialiased with `fwidth`; and pearly off-white
  buttons (`#f2efe6`, 5.5 mm radius, a darker rim at three quarters of it) every 8.5 cm. The
  buttons stay the same on every color and print, as real ones do.
- **Rib** (the hoodie's waistband and cuffs, `src/scene/rib.ts`): fine ridges along the band, about
  1.2 cm apart around the body (fewer around a cuff), darkening the color by up to 22% between them.
  They fade out where they would be finer than a pixel or two, so they never shimmer, and stay off
  on the fit map.
- **Lace** is an opacity mask computed in the shader, no image textures: fine tulle (three thread
  directions, fading to its average coverage when its holes get smaller than a pixel, so it never
  shimmers), five-petal flowers with leaves, and a scalloped hem. Each size is a named constant at
  the top of `lace.ts`. The pattern follows each vertex's arc-length position around the garment
  (`around`) and its height above the hem counted in turns (`upTurns`, below), so it is glued to the
  fabric, tiles evenly around it and keeps its cells square.
- **Pattern coordinates.** Counts around are whole numbers per turn, so a pattern meets itself at
  the back. Going up, a fixed count per meter would stretch cells wherever a ring isn't the assumed
  length, and the garment's rings run from about 0.9 m around at the top of the slip to over 2 m at
  the maxi's hem. So `buildSlip` gives each vertex `upTurns`: its height above the hem divided by
  the circumference of the rings it passes, summed up its column. A grid with the same count per
  turn around and up then has square cells everywhere, slightly larger where the garment is wider,
  as a real print is on a flared cut. Sizes quoted below are on the default slip.
- **Sleeves keep the body's print size.** A sleeve is a much smaller ring than the body, so the
  body's whole number of stripes per turn would crowd around the arm. Each vertex also carries
  `turnScale`, its ring's perimeter over the body's (1 on the body, about 0.4 on a sleeve), and the
  print and lace shaders scale their count around by it: stripes and dots keep their size from the
  body onto the sleeve. The sleeve's own seam (where its pattern wraps) runs under the arm, out of
  sight.
- **Shadows follow what is cut away.** The shadow pass builds its own material and ignores
  `opacityNode` and `alphaTest`, so each garment also sets `maskShadowNode` to the same test: a
  garment mid-dissolve shadows as it looks, and so do lace scallops. Lace's tulle is finer than a
  shadow-map texel, so lace still casts an about solid shadow.
- **Lace trim** is satin with a lace band at the hem: the same mask, solid above `trim` meters
  from the hem (11 cm), with a soft 2 mm edge. Height above the hem comes from a per-vertex
  `fromHem` attribute measured on the pattern, so on a high-low hem the band follows the hem line.
- **Prints** are their own row, so any print goes on any fabric: Plain, Dots, Stripes, Gingham,
  Floral and Leopard
  (`?print=`; `src/scene/print.ts`). They are drawn in the shader on the same coordinates as the
  lace, so a print is glued to the fabric, lines up with the hem and meets itself at the back. Edges are antialiased
  with `fwidth`, and each print fades to its average coverage as it shrinks toward a pixel, so it
  never shimmers. The print color comes from the swatch (`printColor`): a darker tone on light
  colors, near-white on dark ones. A color change only updates two uniforms; the shader is built
  once per print. Links from before prints had their own row (`fabric=dots`, `fabric=gingham`)
  open as satin with dots and cotton with gingham.
  - **Dots**: a staggered grid of round dots (44 per turn, 2 to 3 cm apart, radius 0.2 of a cell).
  - **Stripes**: vertical pyjama stripes, 64 per turn (1.4 to 2 cm apart) and a third of the
    spacing wide. A whole number per turn, so they meet at the back; down a flared skirt they
    spread apart, as on a gored skirt. On the straps they run across, like a striped binding.
  - **Gingham**: bands of the print color half a check wide (52 per turn: 1.7 to 2.5 cm
    checks), running around and up. Where both cross it shows the full print color, where one runs
    alone half of it: the three tones of a real gingham. On dark swatches the check is light on
    dark, which reads as the same pattern.
  - **Floral**: a ditsy print of small five-petal flowers (30 per turn, 3 to 4.4 cm apart) with rounded
    petals (`|cos 2.5θ|` gives five lobes) and an eye in the fabric color. Each flower is nudged off
    its spot, turned and sized by a hash of its cell, so the print reads as tossed rather than in
    rows, and buds fill about half the gaps. The buds' grid has its own stagger that switches at its
    own row edges: sharing the flowers' stagger cut buds in half where it switched.
  - **Leopard**: rosettes (18 per turn, 5 to 7 cm apart) of broken, wobbly rings with a deeper
    tone inside (a third of the print color), and small oval spots between them. Each ring's radius
    waves with three and five lobes and its thickness with two (whole numbers, so it closes); two
    more waves, added, peak in two to four uneven places, and those are the gaps that break the ring
    into C-shaped blotches. A hash per cell nudges (up to 0.18 of a cell), sizes and turns each
    rosette. Rosettes may reach into the next cell, so each pixel checks the four nearest cells and
    keeps the strongest: a single cell, as the floral does, cut big jittered rosettes off in
    straight lines, or forced them into a tidy grid. Spots sit on a finer grid of their own, in a
    third of its cells, and never inside a rosette. On dark swatches it reads as a snow leopard.
- **Chiffon** is sheer: its opacity is 0.62 seen face-on and rises toward 1 at grazing angles
  (`mix(0.62, 1, (1 − |n·v|)^1.5)`), where the eye looks through more threads. So folds, edges
  and the sides of the garment read denser while the form shows through the front, as real chiffon
  does. Unlike lace it is drawn in three passes that need no sorting (`src/scene/sheer.ts`): every
  layer dims what is behind the cloth, then only the nearest layer is lit, weighted by what all of
  them hide. Blended like lace, each fold showed stepped bands, because the layer behind came
  through or not triangle by triangle. The price: a far layer adds density, but its own shading and
  print don't show through. Lace stays blended (double-sided, back faces first), since its net
  reads by the darker layer behind it.
- **Velvet** has no gloss (roughness 0.95) and its pile is shaded in the color node (`pileShade`):
  seen straight on the eye looks into the pile and its shadows, so the color is 35% deeper; toward
  grazing angles it runs along the fibers, which catch the light, so the color goes 55% of the way
  to white (`(1 − |n·v|)^1.6`). The flat front reads rich and dark and folds and the silhouette
  glow, the way velvet photographs. three's sheen alone looked flat and matte; its tint stays nearer
  the fabric's color too (`sheenTint` 0.3 instead of 0.5). Prints and the fit map get the same
  shading.
- **Colors** are seven swatches: ivory, blush, champagne, sage, dusty blue, wine and midnight,
  then a color wheel for any other color. The wheel wraps the browser's own color input, invisible
  over it, so a tap opens the native picker everywhere (phones included) and the garment follows
  while dragging. Once picked, the color sits inside the wheel's rim (`--custom-rim`), and its hex
  takes the place of the swatch name.

## Styles (`src/garments/styles.ts`, built by `buildSlip`)

Every style is one parametric tube with two straps; they differ in length, hem flare, neckline and
two optional cuts:

| Style | Length | Neckline | Special |
| --- | --- | --- | --- |
| Slip | 0.95 m | scoop | |
| Long V | 1.3 m | deep V | |
| Babydoll | 0.6 m | scoop | wide flare |
| Maxi | 1.18 m | V | high-low hem: the back is 9 cm longer (`hemDrop`) |
| Chemise | 0.78 m | scoop | side slits 24 cm high (`slitHeight`) |
| Tank | 1.02 m | scoop | wide straps (`strapColumns` 4, about 6 cm), armholes 8 cm deep |

- **Straps** span `strapColumns` columns of the tube: 2 (the default) is a spaghetti strap, about
  2 cm wide; the tank's 4 make it about 6 cm. Each column is a rail from the front neckline over the
  shoulder to the back, and every rail's apex rows are pinned, so a wide strap rests flat on the
  hanger bar or the shoulder.
- **Armholes**: on every style the top edge dips 5 cm under each arm (`armholeDepth`), in a
  rounded curve from each strap's front around the side seam to its back, as on a real camisole.
  Without it the sides stood as high as the straps and, seen from the front, showed above the
  neckline as the corners of a box.
- **High-low hem**: each column's hem drops by `hemDrop × (1 − sin θ) / 2`, so it is highest at the
  center front and lowest at the center back, smoothly in between.
- **Slits**: the tube is welded around, except over the slit rows at the two sides, where the
  seam column gets a second copy of each vertex. Both copies keep the same rest position, so the
  slit closes at rest and opens only as the cloth moves.
- **Sizes** (`src/garments/sizes.ts`): XS, S, M, L, XL grade the dress form and the garment
  together, by bust from a common women's chart (80, 86, 92, 99, 107 cm; S is the size everything
  was designed at). Around the body, every profile level of the form and every width and depth of
  the garment scale by the girth factor (0.93 to 1.24). Shoulders and strap spacing widen at half
  that rate, as on real bodies, and lengths stay the same. A new size is a new set of colliders, so
  it reloads the engine like a display switch. The differences are as subtle as between real
  neighbouring sizes; side by side, XS and XL read clearly.
- **Try it on**: the "Try it on" button under the sizes (its accessible name is the full "Try it on
  your measurements"; it shares the row with Fit map) opens a short dialog with bust, waist
  and hips in cm, each with where to measure ("fullest point", …) and the accepted range as the
  input's min and max. As you type it shows "Your size: L" (a live region). Trying it on switches
  to the dress form shaped to those measurements and to that recommended size; the panel then says
  "On your measurements: 95 · 76 · 100 cm." with Change and Use the standard form. Sizes smaller
  than the recommended one are disabled with the reason as their tooltip ("Too small for your
  measurements"), because a slip smaller than the form would start inside it; larger ones stay
  open, to see how a looser size falls. Everything is in the URL (`?body=95-76-100`), so a shared
  link opens on that body and the dialog starts from it.
- **Fit map** (`src/scene/fitMap.ts`): the button under the sizes recolors the garment by how far
  each point of the cloth is from the dress form, like the fit maps of garment design tools: raspberry
  where it rests on the body (up to 8 mm, the engines' cloth thickness), peach where it is close but
  free (about 2.5 cm), pale where it hangs away (7 cm and more). The gap is measured in the vertex
  shader against the form's capsules, baked into the shader as constants, so it costs nothing
  measurable and needs no read-back from the GPU. A legend (Snug, a gradient, Loose) sits next to the
  button; its colors are tokens (`--fit-snug`, `--fit-fitted`, `--fit-loose`) kept equal to
  `FIT_COLORS`. The map replaces color and print but keeps the fabric's sheen and lace, and is in
  the URL (`?fit`). It only means something on the dress form: turning it on from the hanger brings
  the form, and going back to the hanger turns it off. Picking a print or a color turns it off too, since it would
  hide them; a new fabric keeps it, because the drape is what it measures. Picking a larger size on a try-on body shows
  the bust and waist easing from snug to fitted.
- **Camera**: each display has a focus and a starting distance (`displays.ts`). The dress form
  frames from farther away and lower, so the longest styles show whole, hem included.
  A top on the hanger is framed closer and higher (focus 1.42 m, 2.5 m away), as a 4:5 product
  shot of the hanger and the hem.
- **Display row**: only the displays the garment is offered on, always in the same order: Hanger, Dress form (or Legs form), Mannequin.
  Tops start on the form with arms; picking a garment keeps a display the visitor chose when the
  new garment is offered on it.

## UI tokens (`src/tokens.css`)

Every color, size and duration the page and the panel use is a CSS custom property in one file.
Custom properties inherit into shadow DOM, so each Lit component in `src/ui/` styles itself with
them and never hard-codes a value. A new theme is one more `:root[data-theme='…']` block.

- **Surfaces.** The panel is frosted glass (`--surface`, 72–74% opaque, `--blur` 20 px plus a
  little saturation), so the studio shows through without hurting legibility. Dialogs use the
  opaque `--surface-solid`. `--surface-sunken` and `--surface-hover` are low-alpha tints of the
  text color, so they work on both themes.
- **Ink and accent.** Picks are shown in two ways. A solid **ink** pill (`--ink` / `--on-ink`, the
  text color inverted) marks a choice in a row: display, style, fabric, the spin toggle. The
  muted rose **accent** (`--accent`, lighter in dark mode for contrast) marks the engine card,
  focus rings and links. It is the only saturated color in the UI, so the garment stays the most
  colorful thing on screen.
- **Type.** System UI sans for controls. A system serif (`--font-display`: New York on Apple,
  Georgia elsewhere) for the brand, the title and dialog headings gives the boutique feel with no
  font files to download or license. Row labels are small, in `--text-muted`.
- **Contrast.** Every text token passes WCAG AA (4.5:1) on the panel over the studio backdrop,
  including the sunken engine cards where NeDO's license note sits: light `--text-faint` #645d57,
  `--text-muted` #57504b; dark #9b948d and #aaa39c. Faint stays a step lighter than muted, so
  labels still recede.
- **Shape.** Pills (`--r-pill`) for every control, 12 px cards, a 20 px panel radius.
  `--control-h` (2.25 rem, and 2.75 rem on phones: a fingertip) is the height of every chip and
  button.

### Themes (`src/theme.ts`)

`ThemeController` resolves the visitor's preference (system, light or dark, stored in
`localStorage` as `cloth.theme`) and sets `<html data-theme>`. The CSS tokens key off that
attribute, and the 3D stage is told through `onChange`. A few lines inline in `index.html`'s
`<head>` set the same attribute by the same rules before the first paint, long before the app's
script arrives, so a dark-mode visitor never sees the light page fade to dark. The theme is picked
in the menu (System · Light · Dark).

## The screen: a bar on top and one tabbed panel

The owner's choice of Dec 31, 2026, over the single long panel with its settings behind a gear: the
panel had grown to 1164 px in a 900 px window, with Sway and Walk at the bottom of it.

**The bar on top (`<top-bar>`)** is what is the same whatever is on show. "Cloth", the brand, at the
left; two buttons at the right, each with a card:

- **Share:** copy link, save photo, record clip, copy embed code.
- **Menu:** the engine (NeDO's license note stays next to it), comparing engines, language (each
  named in itself: English · Español), theme, "What am I looking at?", the credits, how to handle
  the stage, and the frame rate. The demo opens on the best engine the device runs, so nobody needs
  the menu to see it at its best.

The cards are native popovers: a press outside or Escape closes them, focus goes back to the button,
and opening one closes the other. Only the buttons and the cards take the pointer, so the stage
under the bar can still be dragged. What a closed card would hide, its button says: a tick for a
moment after a copy, and the red light with the seconds left while a clip records.

**The panel (`<cloth-panel>`)** is the garment. Its title is the garment's name ("Maxi nightgown",
in Spanish "Camisón maxi"), over a line with what it is made in ("Satin, dots, wine, size S", or the
engine and "loading…" while one loads) and next to Shuffle. Under it, five tabs, so nothing needs a
scroll on a laptop:

| Tab     | Rows                                                                              |
| ------- | --------------------------------------------------------------------------------- |
| Garment | Garment, Style, Robe, Shown on                                                    |
| Fabric  | Fabric, Print, Compare fabrics (and with which)                                   |
| Color   | The swatches and the color wheel                                                  |
| Size    | Size, try it on, fit map with its legend, Compare with the next size              |
| Motion  | Body (Still, Sway, Walk), Wind (Off, Light, Strong) and From, Camera, Reset cloth |

- It folds to the title with the chevron, to clear the stage.
- The tabs are a real tab list: one stop in the tab order, arrows, Home and End move between them,
  and the content is named by its tab. A mark in ink slides under the picked one, and the content
  crossfades with a 6 px rise (`--duration-base`; none under reduced motion).
- **Every motion is always listed**, so it can be found. Picking one on the hanger brings the dress
  form (`aForm` in `main.ts`, the one place that decides it). One that can't be done is off
  with the reason in view: Walk under a top, whose form has no legs, or an engine that can't.
- What the rows offer comes from the data (`displays`, `MOTIONS`, the engine's capabilities), so a
  new display or motion is a new chip and nothing else here.
- **When NeDO is too slow** on the device (see architecture.md, "Too slow to keep"), the switch to
  Jolt is announced over the stage, so it is seen without opening the menu: a
  notice at the bottom center of the stage left of the panel (across the top on phones, where the
  sheet has the bottom edge), with
  one action ("Try NeDO anyway", or "Switch to Jolt" when NeDO was asked for) and a close button.
  It stays until acted on or closed; picking an engine closes it too. It is the only thing over the
  stage that takes the pointer. It rises in like the other messages (no motion under reduced
  motion).
- **Messages never run under the panel.** The status line and the notice center in the stage left
  free of the desktop panel (`--stage-free`, from `--panel-width` and `--panel-inset`) and wrap
  before they would reach it.
- The frame rate is at the end of the menu ("Running at 85 frames per second"): it matters to whoever
  compares engines, not to someone choosing a color. `?debug` still shows the full overlay.

## Components (`src/ui/`)

Props go down from `main.ts` to `<top-bar>` and `<cloth-panel>` and on to their parts. Each part
reports a pick with a `pick` event, and its parent re-emits it as a named event (`style-change`, …).
Only `main.ts` changes state.

| Component          | What it is                                                                    |
| ------------------ | ----------------------------------------------------------------------------- |
| `<top-bar>`        | The brand, and the Share and Menu cards                                       |
| `<cloth-panel>`    | The garment: title, Shuffle, fold, and the five tabs; a sheet on phones       |
| `<engine-picker>`  | Radio cards: where each engine runs, self-collision, license note, how to get |
| `<chip-group>`     | A labelled row of toggle chips with a sliding pill (style, fabric, wind)      |
| `<swatch-picker>`  | Color swatches and a color wheel, with the picked color's name (not on phones) |
| `<modal-dialog>`   | Base for the dialogs: heading, close button, animated open and close          |
| `<credits-dialog>` | Credits and licenses                                                          |
| `<about-dialog>`   | "What am I looking at?": what the demo is, the two engines, what to try       |
| `<try-on-dialog>`  | Bust, waist and hips in cm, with the recommended size as you type             |
| `<stage-overlay>`  | Over the stage: loading pill, one-time drag hint, engine tags, slow notice    |
| `<debug-overlay>`  | `?debug` diagnostics (fps, step time, mesh size)                              |

Chips and swatches are `button`s with `aria-pressed`, and engines are real radio buttons, so
screen readers and Playwright find every control by its visible label.

The Share card (`src/share.ts`, `src/clip.ts`) has four rows. Copying keeps it open, to say how it
went ("Link copied", also read out from a hidden live region); a photo or a clip closes it, since
what follows happens on the stage. **Save photo** renders one frame at pixel ratio 2, whatever the adaptive
resolution is running at, and downloads the centered 4:5 portrait of it (where the garment
stands) as `nightgown-<style>-<fabric>-<color>.png`. The panel is HTML over the canvas, so it is
never in the photo, and with the phone's sheet open the photo is still the whole picture. **Copy link** copies the address, which already mirrors the whole setup; the
row says "Link copied" for 1.8 s. Over plain http, where the Clipboard API does not exist, or
when it refuses (a permissions policy, an unfocused page), it falls back to the legacy copy
command, then gives focus back to the button. If both fail, the row says "Couldn't copy the link".

**Copy embed code** gives the same feedback as the link. It copies an `<iframe>` of
the embed view (`?embed`) with the garment on show: its style, size and try-on body, fabric, print,
color, display, breeze and motion, at the page's own address, 100% wide and 560 px tall, with a
title in the visitor's language. The engine is left out, so each device runs the best it can (and
the copied code never runs NeDO); comparisons and the fit map are left out too, since an embed is one
garment with no controls to explain them.

An embed that does run NeDO (`engine=nedo` added by hand) says so itself, since the menu's note
isn't there: "NeDO · Pretrained weights for non-commercial research use only." in one small muted
line at the bottom left corner of the stage, on a wash of the surface color in light and dark. It
takes no pointer events, so it never blocks pulling the cloth or scrolling the page, and it goes
when NeDO isn't the engine running (a fallback to Jolt). Veil and Jolt embeds show nothing.

**Record clip** saves an 8 s looping video in the same 4:5 crop, at most 1080 × 1350 and 30 fps: MP4
(H.264) where the browser can encode it, since it plays everywhere, social apps included, and WebM
otherwise. The row is left out where a canvas can't be recorded. While it records, the camera turns
once around the garment at a steady speed, front, side, back and front again, so the last frame runs
into the first and the clip loops seamlessly (the studio turns with it, see above). A form that
sways or walks keeps moving in the clip, at a pace that fits whole cycles in the 8 s (the walk
five, a little slower than its own; the sway one), so its legs end where they began. The cloth
never repeats exactly (its folds sit a couple of centimeters off), so the last half second fades
into the frames from just before the clip's start, instead of the folds popping at the loop. The button shows "Recording… 8 s" for the two or so seconds the form takes to ease into
that pace and the cloth to settle in it, before the count starts; the usual pace eases back after. The camera's
angle follows elapsed time, not frames, so the turn takes the same 8 s at any frame rate. The clip
owns the camera while it records: orbiting by hand is off, and so are the controls that would move
the camera or swap the stage (engine, the comparisons, Shown on, Size, Body), disabled as they are while an engine
loads. Those lockouts use `aria-disabled` and ignore presses rather than `disabled`: a focused
control that becomes disabled drops keyboard focus to the page, so pressing Enter on "Dress form"
would lose your place. Only an engine this browser can't run is truly disabled. The cloth can still be pulled and the wind still blows, so a visitor can perform in the
clip; a grab held past the end gets orbiting back on release. Orbit picked during a clip only
changes what the camera does after it. A hidden tab pauses the recorder (rendering and the clip's
clock pause too), so the video has no frozen stretch. The Share button counts down,
with a pulsing red light (steady under reduced motion). Each rendered frame is copied into a 2D
canvas right after it renders, in the same task (as the photo is), and that canvas's stream feeds a
`MediaRecorder`.

## Comparing engines

"Compare engines" sits under the engine cards in the menu. The picked engine stays where it was and
slides left, and the other one weaves in on the right, while the camera eases back to fit both. A
name tag floats above each stage (`<stage-overlay>`, positioned every frame by projecting a point
above the stage, never re-rendered for it). On a phone the camera backs off further, so both fit
the portrait screen. Without WebGPU there is nothing to compare, so the button is disabled, with a
visible line under it saying why (also its accessible description, so keyboard, touch and screen
reader visitors get it, not only a tooltip). Save photo and Record clip keep the whole frame while comparing, so both garments are in them.

**Comparing sizes** ("Compare with M", in the Size tab; `?compare=sizes`) puts
the next size up beside the picked one, on the same body and engine (from XL, the size below, if
it still fits the body). It looks and frames like comparing engines, with "Size S" and "Size M"
tags, and the fit map colors both, so you can see where a size up eases off. Picking another size
moves the pair along. Comparing engines, sizes and fabrics are one choice: starting one stops the
others.

**Comparing fabrics** ("Compare fabrics", in the Fabric tab) hangs the same
garment in two fabrics, each named over it. It starts with the fabric that moves most differently
from the picked one, so the contrast shows at once; "Compare with" picks another. The left one is
still the garment's Fabric row. For a garment made in one fabric (jeans) the button is disabled and
says why in view.

## Phones

Below 640 px wide (`PHONE_QUERY` in `src/ui/shared.ts`, used by both the CSS and the JS), the panel
becomes a **bottom sheet**:

- **Folded** (the default on phones, so the garment fills the screen), it is the handle, the title
  and Shuffle, and nothing else.
- **Open**, it is always as tall: the title, the tabs and four rows, so the tabs stay put under the
  finger from one to the next. A tab with more than four rows scrolls inside.
- **Each row is one line** with its label at the left, and swipes sideways. The picked option scrolls
  into view, and an end that hides more options fades out (`rowStyles` and `markMore` in
  `src/ui/shared.ts`).
- **The garment is framed above the sheet**, moving with it as it opens and folds. It is done
  in the lens (`viewWindow` in `src/scene/compareView.ts`): the camera doesn't move, so whatever the
  visitor was looking at, from wherever, is still there, and photos and clips are the whole picture.
- **Comparing** (engines, sizes or fabrics) and recording a clip fold the sheet: two garments need
  the room, and a clip records what is on screen. While comparing, and only then, a row under the
  folded title keeps "Compare with" and a cross to stop at hand, since what they change is only seen
  with the sheet folded.
- The whole header row is the handle: tap it to toggle, swipe up to open, swipe down to close. The
  bar on top of it is a button, for screen readers and keyboards. Shuffle keeps its own action.
- The sheet covers the bottom edge and respects the home indicator (`safe-area-inset-bottom`), so
  status messages move to the top of the screen, under the bar.

**Touch on the stage.** One finger on the cloth pulls it, and one finger elsewhere orbits. Two
fingers zoom (to where they pinch) and pan. A finger picks the nearest vertex within 5 cm of
its ray (3 cm for a mouse), because a fingertip covers more of the screen. A second finger during
a pull drops the cloth, so a pinch that started on the cloth does not end up dragging it.

## Motion

Motion makes the demo feel responsive. It never decorates. Each animation answers an action, and
each uses the duration tokens:

| Token             | Value  | Used for                                                          |
| ----------------- | ------ | ----------------------------------------------------------------- |
| `--duration-fast` | 140 ms | hover tints, presses, the dialog closing                          |
| `--duration-base` | 280 ms | the chip pill sliding, the swatch ring, the dialog opening        |
| `--duration-slow` | 520 ms | the panel sliding in and folding, the theme crossfade, the camera |

All of them use one curve, `--ease-out` (a quick start that settles softly: `cubic-bezier(0.22, 1,
0.36, 1)`).

- **Pressing** any control scales it to `--press-scale` (0.95) with a CSS transition.
- **Chip pill.** One absolutely positioned pill per group, moved by Motion to the picked chip's box
  (`x`, `y`, `width`, `height`), so it slides across a row and between wrapped rows. A
  `ResizeObserver` re-places it without animating when the layout changes.
- **Panel.** The panel slides in from the right on load. It folds with a CSS
  `grid-template-rows: 1fr → 0fr` transition, which animates the content's real height without
  measuring it. `visibility` flips only at the end, so folded controls leave the tab order and the
  accessibility tree.
- **Credits dialog.** It rises 12 px and grows from 97% as it fades in, and it drops back out
  faster than it came in.
- **Opening** (`src/opening.ts`). The first garment weaves in 30 cm above its place, hangs there for
  0.45 s, falls onto the hanger or the form at the speed gravity gives it, settles, and catches one
  light gust 2 s after it appeared. The whole show takes about five seconds, and the drag hint waits
  for it. Its times are constants next to the physics they follow, not motion tokens.
  - The fall is drawn: the mesh moves and the engine waits, then starts from the rest pose at the
    landing. Cloth in free fall is weightless, so it wouldn't change shape anyway, and it works on
    every engine, whose pins can't move. Jeans don't drop, only weave in: raised, the form's hips
    showed through them.
  - The gust is the breeze rising and dying down once, without turning the Wind row on. Any
    press, key or scroll before it calls it off, and one already blowing dies down: from then on the
    cloth is the visitor's. The camera is never touched, so orbiting during the drop just works.
  - It plays once per visit, also on a shared look. It stays away under reduced motion, on links to a
    comparison, the fit map or a moving form, after a reload for a lost GPU, and under `?debug`, where browser
    tests measure the garment at rest (`?debug&opening` plays it).
- **Garment dissolve.** On an engine or display switch the old garment dissolves (`base`) and the
  new one weaves in (`slow`) while it falls from rest. A rebuilt garment (new style or fabric)
  weaves in too. It is an alpha-tested mask in the garment's shader (`src/scene/dissolve.ts`): 6 mm
  cells of the fabric appear in a hashed order that is fixed on the cloth, so it reads as weaving
  rather than a fade. It is never blended, so no pipeline changes and no transparency sorting:
  fading only moves a uniform, and at 1 every cell passes. Under reduced motion it jumps.
- **Shuffle** (dice icon; "Al azar") dresses the garment in a random look (`src/shuffle.ts`): a new
  style, fabric and color every press, so it always visibly changes, and a print on about 60% of
  looks (most nightwear is plain). Colors come from the swatches, which suit every fabric. It keeps
  the display, size and engine, and turns the fit map off, as picking a print or color does. The
  link updates like any other pick, so a look worth keeping can be copied right away.
- **Wind.** Off, Light or Strong, and which side it comes from while it blows. Light is the breeze
  the demo was tuned with, Strong the most the garments take (`WIND_LIMITS`, docs/verification.md).
  A link can still name any strength between those limits and any direction (`?breeze=0.6&wind=250`):
  it blows as written and shows as the nearest options (`src/ui/wind-levels.ts`). The push rises and
  dies down over 1.5 s with a smoothstep, so the cloth never jerks; the gusts themselves are slow
  (0.13 to 0.71 Hz). It is fixed to the garment, not the camera, so it doesn't turn with Orbit. It
  stays available under reduced motion, because it is something the visitor asks for, and it is off
  by default.
- **Camera.** Fixed, or Orbit: it circles the garment on its own, once every 20 s.
- **No swipe for a gust.** Tried and left out: a quick swipe on the background is also how people
  flick the camera around. Waiting to tell them apart would make every orbit start late, and not
  waiting turns the garment away from the gust.
- **Sway.** The form turns three quarters of the way round and back every
  6 s on Veil and NeDO (12 s on Jolt, which tangles faster), with a slight lean, and the garment follows (docs/architecture.md, "A form that moves"). It eases in
  and out over 1.5 s; turned off, the form stays where it stopped. From the hanger it brings the
  form, as the fit map does. On an engine that can't move the form (none today) it stays in the row,
  off, with the reason on a line under it ("The form can't move on … yet"). Like the wind it
  stays available under reduced motion, but never starts by itself there: a `?motion=turn` link
  opens with the form still. In Spanish: Vaivén.
- **Walk.** Beside Sway, for nightgowns, the skirt and the jeans: the form walks on the spot at
  a calm runway pace, a step with each leg every 1.4 s, and the garment moves with its legs
  (docs/architecture.md, "A form that walks"). One motion at a time: pressing one turns the other
  off, and the form walks wherever its turn left it. While it walks it hangs from a rod from
  above, its ankle rods sunk into the base, so its legs are free rather than sliding on the
  base. Turned off, it eases back to standing. A nightgown's dress form gets legs to walk and hangs the same way (its pole
  would be in their way), so turning Walk on or off there swaps the form and the cloth starts
  again. Tops have no legs under them and don't show the button; an engine that can't walk a form keeps it, off, with the reason under the row. Same
  rule under reduced motion as Sway. In Spanish: Caminar.
- **Toggles keep their label.** Spin, Breeze and Sway show their state with `aria-pressed` (filled when
  on) and Spin's icon, never by changing their text, so the row never reflows.
- **Loading pill.** "Loading NeDO…" in the middle of the stage, but only when a load takes more
  than 250 ms, so quick switches don't flash it. The spinner stops under reduced motion.
- **Drag hint.** On the first visit, once the opening is over (5 s; 1.2 s without it), a pill over the
  skirt says "Drag the nightgown to pull it", with a hand that tugs side to side. It leaves at
  the first touch anywhere or after 6.5 s, and `localStorage` (`cloth.hint-seen`) keeps it from
  coming back on that device.
- **Camera.** Switching between hanger and dress form eases the orbit target to the new focus and
  the camera to the display's distance, keeping the visitor's viewing angle (`tween` in
  `src/ui/motion.ts`).

**Reduced motion.** Under `prefers-reduced-motion: reduce`, `tokens.css` sets every duration to
0 and `--press-scale` to 1. CSS transitions then jump. JS animations read the same tokens through
`duration()` in `src/ui/motion.ts`, so they jump too, and no component has to check the media
query itself.
