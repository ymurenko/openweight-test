# Arrakis — Desert Walk

A Three.js desert game set among an expanded procedural Arrakis landscape. Walk, sprint, look around, jump, fly, and evade telegraphed sandworm attacks. The scene includes an atmospheric sky shader, large asymmetric wind-shaped dunes with sharp curved crests, carved arroyos, varied angular rock clusters and natural landmarks, a crashed spice harvester, a flyable animated ornithopter, procedural sand and rock textures, textured glTF sandworm pop-ups with billowing dust clouds, physics-driven debris, and cinematic post-processing. Terrain, rocks, the harvester hull, and the ornithopter fuselage and animated wing boxes support collision and landing. Rock side collision and landing use transformed triangles rather than rectangular bounds, avoiding invisible corners and floating landing areas. The detailed playable terrain is 1560×1560 units with movement clamped to ±660; the distant terrain begins at ±780, surrounds the detailed mesh without overlapping it, and shares its detailed edge vertices so the visible sand and collision surface stay aligned. The same large-dune field extends the horizon beyond the playable area. Three layered procedural mountain ridges rise beyond the expanded terrain to the north, becoming paler with distance in warm atmospheric haze.

### M4 terrain and atmosphere

The playable dune field uses one prevailing wind `(0.8, 0.6)`. Broad domain warping bends crests into sinuous crescents and merges, while a fixed roughly 240-unit spacing and varying height produce dunes up to about 50 units tall. Each profile has a gentle convex windward rise and a short linear slip face near 33°, meeting at a sharp crest rather than a rounded sine-wave ridge. Fine ripples are a tiling normal map, not terrain geometry; a world-normal shader mask removes them from steep downwind slip faces while retaining them on windward slopes and flats. The sand color combines seamless multi-scale mottling, fine grain, sparse mineral flecks, and broad vertex-color patches. Color and normal maps use different tiling scales, and the low-strength, warped, broken ripples avoid a hatched appearance in close-up views. A separate world-space modulation layer adds broader, patchier color variation only to nearly level inter-dune ground; its slope mask leaves the dune texture unchanged. Rocks search nearby low-slope sites and are partly buried in inter-dune flats.

The sun is aligned with the sky and wind at approximately 20° elevation, with warm direct light and cooler fill for shadowed slip faces. Sand uses a pale tan/beige palette. Exponential warm haze and three mountain layers provide distance grading and layered silhouettes.

## Run

Requires Node.js and a browser with WebGL and Pointer Lock support.

```sh
npm install --ignore-scripts
npm start
```

Open the local address printed by the server. The server uses Node's built-in HTTP module; there is no framework or build step.

## Controls

- **WASD / arrow keys** — walk
- **Mouse** — look around (click the game to capture the pointer); scroll to zoom while piloting the ornithopter
- **Shift** — sprint
- **Space** — jump when grounded; land on terrain, rock, or harvester surfaces
- **E** — enter a nearby ornithopter; while flying low enough, request touchdown
- **Esc** — release the pointer and pause; the pause menu contains screenshot and debug tools

### Screenshot and debug tools

Open **Esc → Capture screenshot** to download a PNG through the browser's normal downloads flow. The capture is taken immediately after the WebGL post-processing render and contains only the 3D canvas: Stats.js, the HUD, and the pause menu are not included. The filename includes a timestamp and the capture camera's world X/Y/Z coordinates, yaw, and pitch, for example `2027-01-01T06-37-22-727Z_X-25.16_Y104.80_Z234.67_YAW726.1_PITCH-10.4.png`.

The pause menu also provides three independent debug options:

- **Free flight** — a separate no-gravity, no-collision debug camera. WASD and the mouse move/look, **Space** ascends, and **Shift** descends. It starts at the current view and leaves the underlying walker and ornithopter state untouched; normal updates resume when it is switched off. Attacks and debris do not advance while this camera is active.
- **World coordinates** — shows the active view's world X/Y/Z position, yaw, pitch, and grounded/airborne or ornithopter state. Walking coordinates refer to the player's feet; free-flight coordinates refer to the debug camera.
- **Collision geometry** — overlays the registered rock, harvester, and animated ornithopter collision triangles in cyan/magenta, with rectangular bounds used only for colliders that have no triangle data. The overlay follows the aircraft as it moves.

While flying the ornithopter, **W/S** move forward/back and **Space/Shift** climb/descend. With W or S held, **A/D** turn; with neither pressed, **A/D** strafe left/right instead. Diving accelerates smoothly to a maximum total speed of **72 units/s**, twice the normal 36-unit/s flight speed. Releasing **Shift** immediately starts a five-second linear recovery ramp from the current dive speed (72 units/s at full dive) down to **35 units/s**, after which normal flight resumes; pressing Shift again cancels the recovery. Opposing the current horizontal motion instead cancels that heading's recovery and brakes the existing momentum before reverse thrust begins, so switching from W to S does not instantly redirect dive speed. The mouse orbits the third-person camera without changing the flight controls, and the scroll wheel zooms between **10 and 60 units** from the default 24-unit view. After entering, the start (0–11s) and liftoff (11–16s) stages play automatically; the startup sound plays through both stages and the flight sound begins after it ends naturally, without cutting it off. Controls unlock for the flying stage, whose two-second animation loops as three passes matched to the six-second flight sound. Nose-up climbing reduces forward airspeed, while a nose-down descent strongly increases it. Low altitude shows **Press E to land** instead of triggering an animation automatically. Requesting landing lets the current flight loop finish before the touchdown animation and landing sound begin. Touchdown is followed immediately by power-down; the landing sound may continue during power-down. The player remains in the cockpit until the touchdown and power-down animations and the landing audio have all finished, then returns to first-person walking beside the aircraft when a safe exit is available. Start, flight, and landing sounds are mutually exclusive. If every nearby exit is obstructed, the cockpit remains active and retries instead of teleporting into geometry.

A sandworm attack keeps its directional distance warning text in the HUD but has no ground warning circle. The restored textured glTF worm rises and falls with the original popup animation and a shared pool of soft, expanding, sand-coloured dust-cloud sprites. A dense ring starts at the footprint edge, with larger central clouds covering the worm's complete ground footprint. Each cloud's initial size is randomized independently by ±30% of its base size. Additional ring and interior emissions follow the body while it intersects the terrain during both rise and return, hiding clipping boundaries across uneven ground. The worm and popup height are 1.5× the previous restored popup (3× the pre-dust version): the worm diameter is 49.2 units and the popup volume is 96 units. Its warning, rise/fall, and dust timeline plays at half speed, giving a 6.4-second real-time warning and a 14.2-second attack duration. Attack spawn cooldowns remain 18–26 seconds with at most one active warning. Standing still suppresses new attacks, but an attack already in progress continues and can hit a stationary player. A hit uses the established 24.6-unit attack radius and requires an unobstructed line from the attack's terrain-level target to the player, so rocks and the harvester hull block attacks. Hits remove 34 vitality and trigger a damage flash; surviving an attack increases the survival counter. The strike releases a bounded pool of Cannon-es debris that falls and collides with the ground. Entering the ornithopter clears active worms and pauses attack scheduling; attacks resume with the remaining timer after the player exits. The 12-second sandworm eruption clip starts with the attack and warning text. Its playback remains stretched to 14.2 seconds, ending 1.2 seconds after the slowed worm's visible disappearance at 13.0 seconds; the attack sequence remains 14.2 seconds. Eruption gain is 1.5× the previous distance-based gain (50% louder) and falls with horizontal distance from the worm. The mouth emerges at 6.8 seconds, where `sandworm_burst.wav` plays at 4× gain in sync with the first visible mouth and dust frame, with distance attenuation. On-foot camera shake is twice as intense as the previous revision, starts gently with the eruption audio, peaks with the mouth burst, settles into a gentle shake, and fades to zero when the worm disappears; it is attenuated by distance and is not applied in the ornithopter or debug free-flight camera. The return into the ground uses an ease-in-circ curve over twice the former duration (3.6 real-time seconds), beginning with a gentle descent and accelerating into the sand. Denser, larger, more opaque ring and interior clouds cover the clipping areas during both rise and return.

The 2-minute wind ambience loops during active play. It fades out over two seconds as the ornithopter starts taking off, stays silent in flight and during the pending flight-loop landing wait, fades in with the touchdown animation, and returns to full volume at touchdown. Walk and run footstep loops play only during actual grounded movement at 0.1875 gain (half the previous 0.375 gain and one quarter of the original 0.75 gain), with running replacing walking rather than overlapping it. All sound effects are optional if a browser cannot load or decode them; pausing suspends audio and resuming preserves the current wind fade.

A crashed spice harvester landmark rests west of the spawn area, tilted and partially buried in the sand. Its supplied glTF is normalized to a 42-unit length and uses a lightweight oriented hull with a convex side outline and triangle landing surfaces. A broad sand dune rises behind it and provides a natural route to the rear roof edge. The browser asset is an offline, vertex-clustered derivative of the original model, merged into seven material batches with its base-color textures retained.

An Atreides ornithopter is parked north of the spawn. Walk close and press **E** to pilot it. Its local glTF derivative preserves the supplied skinned mesh and 33.8-second animation, split into five independently triggered stages. A convex collision hull is built from the skinned `MAIN.001` fuselage meshes; animation-aware port and starboard `BLADES` boxes handle the moving wings. The aircraft collides with the same terrain, rock, and harvester geometry as the player, using triangles for narrow-phase contact. The fuselage uses opaque alpha cutout rendering so dust remains depth-occluded. All aircraft materials are capped at 0.2 metalness and at least 0.78 roughness (with reduced specular intensity where supported) so the source's highly metallic surfaces receive diffuse light without an environment map and have softer highlights. An albedo-matched emissive lift at 0.25 intensity brightens shadowed panels further without reducing metalness or changing the source textures. The flight controller adds smooth helicopter-like thrust, turning, pitch-dependent airspeed, altitude control, and prompt-driven landing. Base forward speed is 36 units/s (50% faster than before), diving is capped at 72 units/s total speed, the HUD shows speed and altitude above ground, and the three-pass flying animation uses playback rates of 1× while hovering or gaining altitude, 1.25× during level horizontal movement, and 1.5× during a dive. The flight audio always remains at its original 1× rate and uses a 0.5 base Web Audio gain to balance the startup and landing transitions; velocity and hover state never pitch, stretch, or otherwise modify it. Startup and landing retain unity base gain. All three clips attenuate with the camera's actual distance from the aircraft: gain is unity at the default 24-unit view, louder when zoomed in, and quieter when zoomed out, including clips started after the distance has changed. Vertical motion takes priority for the animation, so climbing remains at normal speed even with horizontal momentum; the other animation stages keep their normal playback speed. The third-person camera orbits the wing-hub pivot, blending between landed and flying pivots during liftoff and touchdown. Liftoff, touchdown, power-down, and flight within 8 units of the ground emit ground-hugging rotor-wash dust from both wings only. Independent emission accumulators keep both wings evenly supplied, including at low emission rates. Inner-wing puffs are smaller and wing-tip puffs are larger with more particles; nothing emits around the fuselage. High-altitude flight and the parked aircraft do not emit dust. Gentle non-flat surfaces are aligned with the aircraft, leg clipping is limited to 0.35 units, wing clearance is retained, and landing tilt never exceeds 10°.

The performance monitor in the upper-left shows FPS, frame time, and additional panels; click it to cycle. **GPU** shows draw calls, **CPU** shows average JavaScript frame time, and **RAM** shows JavaScript heap usage where the browser exposes `performance.memory`. The monitor also identifies the GPU renderer when available. Web pages do not expose true GPU/CPU utilization or total system RAM, so the monitor does not claim to measure them. The cinematic pipeline uses ambient occlusion, depth of field, bloom, film grain, vignette, color grading, and ACES tone mapping.

## Asset credits

This work is based on "Dune Sandworm" (https://sketchfab.com/3d-models/dune-sandworm-9f214d9ec26044e6aae75ff105c83989) by solodovnykov (https://sketchfab.com/solodovnykov) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). The original license notice is included at `assets/sandworm/license.txt`.

This work is based on "DUNE – Spice Harvester" (https://sketchfab.com/3d-models/dune-spice-harvester-6ade4038b15e4f7f97ca9476f3b29973) by JamesDo (https://sketchfab.com/jamehieu) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). The original license notice is included at `assets/spice-harvester/license.txt`; the local glTF is a compact derivative of that supplied model.

This work is based on "Atreides ornithopter from Dune" (https://sketchfab.com/3d-models/atreides-ornithopter-from-dune-cb6e374f41f740c09eefd05b14ff4add) by sanchello (https://sketchfab.com/sanchello) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). The original license notice is included at `assets/ornithopter/license.txt`; the local glTF preserves the skinned geometry and animation with optimized base-color textures.

## Project layout

- `server.js` — small static server for the game, pinned browser modules, and local assets (including glTF, GLB, and bin files)
- `src/main.js` — renderer, player controls, game loop, attack scheduling, and debug-tool integration
- `src/debug.js` — free-flight movement, coordinate formatting, clean canvas downloads, and collision wireframes
- `src/post-processing.js` — advanced cinematic effects and tone mapping
- `src/physics.js` — pooled Cannon-es impact debris
- `src/dust.js` — bounded billowing dust-cloud pool with sand-coloured procedural soft sprites, ring/central emission, growth, fading, and terrain clearance
- `src/terrain.js` — deterministic large asymmetric dune field, sharp curved crests, arroyos, the local harvester dune, mesh-aligned height sampling, the threefold-expanded playable world, distant terrain, and rock geometry
- `src/mountains.js` — three deterministic northern mountain layers with ridged peaks and distance-hazed vertex colors
- `src/environment.js` — deterministic instanced boulders, slabs, shards, flat-site buried rocks, natural landmarks, and triangle-backed collision geometry
- `src/sites.js` — shared landmark placement constants
- `src/harvester.js` — local glTF loading, normalization, crashed-landmark placement, and lightweight oriented-hull collision
- `src/ornithopter.js` — local skinned glTF loading, five-stage animation state, motion-responsive three-pass flight animation, fixed-rate flight audio, fuselage-hull collision, fly-by-wire flight, and third-person vehicle support
- `src/ornithopter-audio.js` — exclusive, camera-distance-attenuated Web Audio playback for the supplied startup, flight, and landing WAV clips
- `src/soundscape.js` — independent wind, footstep, and distance-attenuated sandworm-eruption and mouth-burst playback
- `src/textures.js` — generated multi-scale sand/rock textures and wind-aligned ripple normal maps
- `src/worm.js` — glTF loading/normalization, sandworm pop-ups, attack shake timing, and eruption dust-cloud triggers
- `assets/sandworm/` — reviewed local glTF, geometry buffer, textures, and CC-BY-4.0 license notice
- `assets/spice-harvester/` — reviewed compact harvester glTF, geometry buffer, base-color textures, and CC-BY-4.0 license notice
- `assets/ornithopter/` — reviewed animated ornithopter glTF, geometry buffer, optimized base-color textures, and CC-BY-4.0 license notice
- `assets/ornithopter_start.wav`, `assets/ornithopter_flight.wav`, and `assets/ornithopter_landing.wav` — local user-supplied audio clips
- `assets/sandworm_eruption.wav`, `assets/sandworm_burst.wav`, `assets/wind_ambiance.wav`, `assets/footsteps_walk_loop.wav`, and `assets/footsteps_run_loop.wav` — local user-supplied sound effects
- `src/game-logic.js` — pure movement, terrain/rock collision, jumping, and attack line-of-sight helpers
- `progress_log.md` — milestone status and verification log
- `test/` — Node built-in tests

## Test

```sh
npm test
```

Runtime dependencies are pinned exactly in `package.json` and `package-lock.json`: **three@0.180.0**, **postprocessing@6.39.6**, **simplex-noise@4.0.3**, **cannon-es@0.20.0**, and **stats.js@0.17.0**. Install scripts are disabled during setup. The sandworm, harvester, and ornithopter use the reviewed local files in `assets/sandworm/`, `assets/spice-harvester/`, and `assets/ornithopter/`; no runtime network assets are required. This iteration is designed for desktop browsers; touch controls, saving, and multiplayer are not included. Ornithopter and soundscape audio are optional if a browser cannot decode or load a clip.
