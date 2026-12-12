# Design

How the demo looks and moves, and why. The goal is a soft product-photography studio: the garment is
the subject, everything else is quiet. Values live in code as named constants (stage) and CSS tokens
(UI); this page explains them so they can be tuned with intent.

## Stage (`src/scene/studio.ts`)

- **Seamless backdrop (cyclorama).** The floor curves up into a wall behind the garment (a quarter
  circle cove, 1.4 m radius), so there is no horizon line, as in a photo studio. Fog matching the
  background hides the backdrop's far edges.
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

- **Hanger** on a display arm coming out of the backdrop wall, so it does not float.
- **Dress form.** The colliders are capsules (every engine supports them). What is drawn is a smooth
  torso fitted **inside** them (`src/scene/formSurface.ts`): for each height and angle, march
  inwards until inside a capsule, smooth over neighbouring heights and angles, never go past the
  capsules, and pull in by 3 mm. A unit test checks the drawn surface never pokes out of the
  colliders, so cloth resting on them never looks sunk into the form. Jersey-covered torso, turned
  wooden neck cap, metal pole and base.

## Fabrics (`src/fabrics.ts`, `src/scene/garmentMesh.ts`, `src/scene/lace.ts`)

- Physical material with sheen (the soft rim highlight of cloth); roughness and sheen per fabric.
- **Lace** is an opacity mask computed in the shader, no image textures: fine tulle (three thread
  directions, fading to its average coverage when its holes get smaller than a pixel, so it never
  shimmers), five-petal flowers with leaves, and a scalloped hem. Each size is a named constant at
  the top of `lace.ts`. The pattern follows each vertex's rest position and its arc-length position
  around the garment, so it is glued to the fabric and tiles evenly around it.
