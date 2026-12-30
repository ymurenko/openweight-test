# Arrakis — Desert Walk

A first-person Three.js game set among an expanded procedural Arrakis landscape. Walk, sprint, look around, jump, and evade telegraphed sandworm attacks. The scene includes an atmospheric sky shader, wind-shaped simplex dunes, carved arroyos, varied angular rock clusters and natural landmarks, procedural sand and rock textures, animated wind-blown sand, continuous articulated worm pop-ups with dust, physics-driven debris, and cinematic post-processing. Terrain and rocks support collision, and Space jumps onto rock surfaces. The distant terrain surrounds the detailed playable mesh without overlapping it and shares its detailed edge vertices, so the visible sand and collision surface stay aligned. A half-height procedural desert mountain range rises to the north, tapering at both ends with varied peaks and warm rock colors in atmospheric haze.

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

A sandworm marks its strike area with a pulsing ring and a directional distance readout. Its continuous, tapered body has procedural surface detail, articulated movement, and a wide, static conical mouth opening—90% of the top body width—lined with four layers of thin inward-pointing teeth. Move outside the ring as the worm makes its pop-up. Hits remove 34 vitality, trigger a damage flash and camera shake, and surviving an attack increases the survival counter. Each impact also releases a bounded pool of Cannon-es debris that falls and collides with the ground.

The optional performance monitor in the upper-left shows FPS and frame time; click it to cycle panels. The cinematic pipeline uses ambient occlusion, depth of field, bloom, film grain, vignette, color grading, and ACES tone mapping.

## Project layout

- `server.js` — small static server, limited to the game and pinned browser modules
- `src/main.js` — renderer, player controls, game loop, and attack scheduling
- `src/post-processing.js` — advanced cinematic effects and tone mapping
- `src/physics.js` — pooled Cannon-es impact debris
- `src/terrain.js` — deterministic simplex-noise dunes, arroyos, mesh-aligned height sampling, a surrounding distant-terrain ring, and rock geometry
- `src/mountains.js` — deterministic northern desert mountain range with ridged peaks and vertex-colored rock
- `src/environment.js` — deterministic instanced boulders, slabs, shards, buried rocks, natural landmarks, and collision bounds
- `src/textures.js` — generated simplex-noise sand and rock textures
- `src/worm.js` — warning markers, short sandworm pop-ups, and dust animation
- `src/game-logic.js` — pure movement, terrain/rock collision, and jump helpers
- `progress_log.md` — milestone status and verification log
- `test/` — Node built-in tests

## Test

```sh
npm test
```

Runtime dependencies are pinned exactly in `package.json` and `package-lock.json`: **three@0.180.0**, **postprocessing@6.39.6**, **simplex-noise@4.0.3**, **cannon-es@0.20.0**, and **stats.js@0.17.0**. Install scripts are disabled during setup. No external textures, HDRIs, or models are required. This iteration is designed for desktop browsers; touch controls, audio, saving, and multiplayer are not included.
