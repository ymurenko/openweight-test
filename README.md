# Arrakis — Desert Walk

A Three.js desert game set among an expanded procedural Arrakis landscape. Walk, sprint, look around, jump, and evade telegraphed sandworm attacks. The scene includes an atmospheric sky shader, wind-shaped simplex dunes, carved arroyos, varied angular rock clusters and natural landmarks, a crashed spice harvester, a flyable animated ornithopter, procedural sand and rock textures, animated wind-blown sand, textured glTF sandworm pop-ups with dust, physics-driven debris, and cinematic post-processing. Terrain, rocks, and the harvester hull support collision and landing. Rock side collision and landing use the transformed rock triangles rather than rectangular bounds, avoiding invisible corners and floating landing areas. The detailed playable terrain is 1560×1560 units with movement clamped to ±660; the distant terrain begins at ±780, surrounds the detailed mesh without overlapping it, and shares its detailed edge vertices so the visible sand and collision surface stay aligned. Broad, low, smooth dune ridges extend the horizon beyond the playable area. A half-height procedural desert mountain range rises beyond the expanded terrain to the north, tapering at both ends with varied peaks and warm rock colors in atmospheric haze.

## Run

Requires Node.js and a browser with WebGL and Pointer Lock support.

```sh
npm install --ignore-scripts
npm start
```

Open the local address printed by the server. The server uses Node's built-in HTTP module; there is no framework or build step.

## Controls

- **WASD / arrow keys** — walk
- **Mouse** — look around (click the game to capture the pointer)
- **Shift** — sprint
- **Space** — jump when grounded; land on terrain, rock, or harvester surfaces
- **E** — enter a nearby ornithopter; while flying, request landing
- **Esc** — release the pointer and pause

While flying the ornithopter, **W/S** move forward/back, **A/D** turn, and **Space/Shift** climb/descend. The camera switches to third person, the supplied takeoff animation plays, and the in-flight animation loops. Descending close to the ground automatically plays the landing animation; landing returns you to first-person walking beside the aircraft.

A sandworm marks its strike area with a pulsing ring and a directional distance readout. The supplied Dune Sandworm glTF is rotated upright, centered, and scaled to the attack area; its long body extends below the sand during the same timed pop-up. The model has no animation clips, so its mouth and body pose remain static while the whole worm rises and falls. Move outside the ring as the worm makes its pop-up. Hits remove 34 vitality, trigger a damage flash and camera shake, and surviving an attack increases the survival counter. A hit also requires an unobstructed line from the worm's terrain-level target to the player, so rocks and the harvester hull block attacks. Each impact releases a bounded pool of Cannon-es debris that falls and collides with the ground.

A crashed spice harvester landmark rests west of the spawn area, tilted and partially buried in the sand. Its supplied glTF is normalized to a 42-unit length and uses a lightweight oriented hull with a convex side outline and triangle landing surfaces. A broad sand dune rises behind it and provides a natural route to the rear roof edge. The browser asset is an offline, vertex-clustered derivative of the original model, merged into seven material batches with its base-color textures retained.

An Atreides ornithopter is parked north of the spawn. Walk close and press **E** to enter it. Its local glTF derivative preserves the supplied skinned mesh and 33.8-second takeoff, flight, and landing animation; the flight controller adds smooth helicopter-like thrust, turning, altitude control, and automatic low-altitude landing.

The optional performance monitor in the upper-left shows FPS and frame time; click it to cycle panels. The cinematic pipeline uses ambient occlusion, depth of field, bloom, film grain, vignette, color grading, and ACES tone mapping.

## Asset credits

This work is based on "Dune Sandworm" (https://sketchfab.com/3d-models/dune-sandworm-9f214d9ec26044e6aae75ff105c83989) by solodovnykov (https://sketchfab.com/solodovnykov) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). The original license notice is included at `assets/sandworm/license.txt`.

This work is based on "DUNE – Spice Harvester" (https://sketchfab.com/3d-models/dune-spice-harvester-6ade4038b15e4f7f97ca9476f3b29973) by JamesDo (https://sketchfab.com/jamehieu) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). The original license notice is included at `assets/spice-harvester/license.txt`; the local glTF is a compact derivative of that supplied model.

This work is based on "Atreides ornithopter from Dune" (https://sketchfab.com/3d-models/atreides-ornithopter-from-dune-cb6e374f41f740c09eefd05b14ff4add) by sanchello (https://sketchfab.com/sanchello) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). The original license notice is included at `assets/ornithopter/license.txt`; the local glTF preserves the skinned geometry and animation with optimized base-color textures.

## Project layout

- `server.js` — small static server for the game, pinned browser modules, and local assets (including glTF, GLB, and bin files)
- `src/main.js` — renderer, player controls, game loop, and attack scheduling
- `src/post-processing.js` — advanced cinematic effects and tone mapping
- `src/physics.js` — pooled Cannon-es impact debris
- `src/terrain.js` — deterministic simplex-noise dunes, arroyos, the local harvester dune, mesh-aligned height sampling, the threefold-expanded playable world, broad distant dune ridges, a surrounding distant-terrain ring, and rock geometry
- `src/mountains.js` — deterministic northern desert mountain range with ridged peaks and vertex-colored rock
- `src/environment.js` — deterministic instanced boulders, slabs, shards, buried rocks, natural landmarks, and triangle-backed collision geometry
- `src/sites.js` — shared landmark placement constants
- `src/harvester.js` — local glTF loading, normalization, crashed-landmark placement, and lightweight oriented-hull collision
- `src/ornithopter.js` — local skinned glTF loading, animation segmentation, fly-by-wire flight, takeoff/landing state, and third-person vehicle support
- `src/textures.js` — generated simplex-noise sand and rock textures
- `src/worm.js` — glTF loading/normalization, warning markers, sandworm pop-ups, and dust animation
- `assets/sandworm/` — reviewed local glTF, geometry buffer, textures, and CC-BY-4.0 license notice
- `assets/spice-harvester/` — reviewed compact harvester glTF, geometry buffer, base-color textures, and CC-BY-4.0 license notice
- `assets/ornithopter/` — reviewed animated ornithopter glTF, geometry buffer, optimized base-color textures, and CC-BY-4.0 license notice
- `src/game-logic.js` — pure movement, terrain/rock collision, jumping, and attack line-of-sight helpers
- `progress_log.md` — milestone status and verification log
- `test/` — Node built-in tests

## Test

```sh
npm test
```

Runtime dependencies are pinned exactly in `package.json` and `package-lock.json`: **three@0.180.0**, **postprocessing@6.39.6**, **simplex-noise@4.0.3**, **cannon-es@0.20.0**, and **stats.js@0.17.0**. Install scripts are disabled during setup. The sandworm, harvester, and ornithopter use the reviewed local files in `assets/sandworm/`, `assets/spice-harvester/`, and `assets/ornithopter/`; no runtime network assets are required. This iteration is designed for desktop browsers; touch controls, audio, saving, and multiplayer are not included.
