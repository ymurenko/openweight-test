# Arrakis — Desert Walk

A first-person Three.js game set among an expanded procedural Arrakis landscape. Walk, sprint, look around, jump, and evade telegraphed sandworm attacks. The scene includes an atmospheric sky shader, wind-shaped simplex dunes, carved arroyos, varied angular rock clusters and natural landmarks, procedural sand and rock textures, animated wind-blown sand, textured glTF sandworm pop-ups with dust, physics-driven debris, and cinematic post-processing. Terrain and rocks support collision, and Space jumps onto rock surfaces. Rock side collision and landing use the transformed rock triangles rather than rectangular bounds, avoiding invisible corners and floating landing areas. The detailed playable terrain is 1560×1560 units with movement clamped to ±660; the distant terrain begins at ±780, surrounds the detailed mesh without overlapping it, and shares its detailed edge vertices so the visible sand and collision surface stay aligned. Broad, low, smooth dune ridges extend the horizon beyond the playable area. A half-height procedural desert mountain range rises beyond the expanded terrain to the north, tapering at both ends with varied peaks and warm rock colors in atmospheric haze.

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
- **Space** — jump when grounded; land on terrain or rock surfaces
- **Esc** — release the pointer and pause

A sandworm marks its strike area with a pulsing ring and a directional distance readout. The supplied Dune Sandworm glTF is rotated upright, centered, and scaled to the attack area; its long body extends below the sand during the same timed pop-up. The model has no animation clips, so its mouth and body pose remain static while the whole worm rises and falls. Move outside the ring as the worm makes its pop-up. Hits remove 34 vitality, trigger a damage flash and camera shake, and surviving an attack increases the survival counter. Each impact also releases a bounded pool of Cannon-es debris that falls and collides with the ground.

The optional performance monitor in the upper-left shows FPS and frame time; click it to cycle panels. The cinematic pipeline uses ambient occlusion, depth of field, bloom, film grain, vignette, color grading, and ACES tone mapping.

## Asset credits

This work is based on "Dune Sandworm" (https://sketchfab.com/3d-models/dune-sandworm-9f214d9ec26044e6aae75ff105c83989) by solodovnykov (https://sketchfab.com/solodovnykov) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). The original license notice is included at `assets/sandworm/license.txt`.

## Project layout

- `server.js` — small static server for the game, pinned browser modules, and local assets (including glTF, GLB, and bin files)
- `src/main.js` — renderer, player controls, game loop, and attack scheduling
- `src/post-processing.js` — advanced cinematic effects and tone mapping
- `src/physics.js` — pooled Cannon-es impact debris
- `src/terrain.js` — deterministic simplex-noise dunes, arroyos, mesh-aligned height sampling, the threefold-expanded playable world, broad distant dune ridges, a surrounding distant-terrain ring, and rock geometry
- `src/mountains.js` — deterministic northern desert mountain range with ridged peaks and vertex-colored rock
- `src/environment.js` — deterministic instanced boulders, slabs, shards, buried rocks, natural landmarks, and triangle-backed collision geometry
- `src/textures.js` — generated simplex-noise sand and rock textures
- `src/worm.js` — glTF loading/normalization, warning markers, sandworm pop-ups, and dust animation
- `assets/sandworm/` — reviewed local glTF, geometry buffer, textures, and CC-BY-4.0 license notice
- `src/game-logic.js` — pure movement, terrain/rock collision, and jump helpers
- `progress_log.md` — milestone status and verification log
- `test/` — Node built-in tests

## Test

```sh
npm test
```

Runtime dependencies are pinned exactly in `package.json` and `package-lock.json`: **three@0.180.0**, **postprocessing@6.39.6**, **simplex-noise@4.0.3**, **cannon-es@0.20.0**, and **stats.js@0.17.0**. Install scripts are disabled during setup. The sandworm uses the reviewed local files in `assets/sandworm/`; no runtime network assets are required. This iteration is designed for desktop browsers; touch controls, audio, saving, and multiplayer are not included.
