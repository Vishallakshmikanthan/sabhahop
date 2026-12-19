# SabhaHop artwork

The stage, instruments, hall and rosette are original project artwork. No separate third-party art license applies. This repository does not specify a standalone redistribution license for the original assets. No reference-site graphics, artist photos, recordings, floor plans or inventory were imported.

| Asset | Source and scope |
| --- | --- |
| `stage.webp` and the transparent instrument WebPs | Cycles renders from `studio.py`. These also serve as the non-WebGL and reduced-motion views. |
| `rosette.svg`, stage linework and curtains | Original SVG and CSS in the web app. The posters use instrument illustrations even for vocal acts. An illustration does not assert that a particular accompanist is appearing. |
| `veena.glb`, `drum.glb`, `pot.glb`, `tambura.glb`, `violin.glb` | Procedural Blender studies with simplified curves, baked vertex shading and realtime lighting. These are illustrative models, without instrument-maker or musician validation. |
| `hall.glb` and auditorium | Fictional stage and shell from the same studio. Three.js adds row risers, rails, lights, a stage instrument and instanced seats using `lotus-1` from `packages/domain/model.ts`. Aisles, rake and seated eye height are illustrative. No balcony is modeled. The WebGL scene has no inventory or checkout authority. |

## Rebuild in Blender 5.2

Run these from the repository root in fresh background processes. The script clears its working scene. Use the full path to the Blender executable if needed.

```sh
blender --background --factory-startup --python-exit-code 1 -P art/studio.py -- final
blender --background --factory-startup --python-exit-code 1 -P art/studio.py -- cards
blender --background --factory-startup --python-exit-code 1 -P art/studio.py -- cards models
node art/pack.mjs
```

The final two commands suffice for a models-only rebuild. The intermediate GLBs stay under `.local/models`. The packing script uses npm exec with gltfpack 1.3.0 to simplify and compress the meshes. The browser uses Three.js and the MIT-licensed Meshopt decoder distributed with Three.js. See [bundled software notices](../apps/web/public/licenses.txt).

## Runtime

The native scroll timeline in `motion.ts` schedules camera changes with requestAnimationFrame. Offscreen sections stop drawing. The scene loader respects the browser motion preference and retains the poster on failure. The hall starts in 2D. Explicitly opening 3D with reduced motion jumps to a still seat view. A single renderer draws both comparison cameras. Distances are horizontal distances to stage centre, angles use the hall centreline and rise is relative to the front row.
