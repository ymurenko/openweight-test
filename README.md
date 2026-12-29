# Arrakis — Desert Walk

A first-person Three.js game set among an expanded procedural Arrakis landscape. Walk, sprint, look around, and dodge telegraphed sandworm attacks. The scene includes an atmospheric sky shader, distant dunes, procedural sand and rock textures, animated wind-blown sand, short worm pop-ups with dust, and cinematic post-processing.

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
- **Space** — dodge in the current movement direction, or forward if standing still
- **Esc** — release the pointer and pause

A sandworm marks its strike area with a pulsing ring and a directional distance readout. Its body matches the warning ring's width and ends in a narrow mouth with inward-pointing teeth. Move outside the ring or dodge as the worm makes its short pop-up. Hits remove 34 vitality, trigger a damage flash and camera shake, and surviving an attack increases the survival counter.

## Project layout

- `server.js` — small static server, limited to the game and pinned Three.js package
- `src/main.js` — renderer, player controls, game loop, and attack scheduling
- `src/terrain.js` — deterministic procedural dunes, distant terrain, and rock geometry
- `src/textures.js` — generated sand and rock textures
- `src/worm.js` — warning markers, short sandworm pop-ups, and dust animation
- `src/game-logic.js` — small pure movement and collision helpers
- `test/` — Node built-in tests

## Test

```sh
npm test
```

The only runtime dependency is **three@0.180.0**, pinned exactly in `package.json` and `package-lock.json`. Install scripts are disabled during setup. This iteration is designed for desktop browsers; touch controls, audio, saving, and multiplayer are not included.
