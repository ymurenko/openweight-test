# Progress Log

## Goal

Improve the desert game's visual fidelity and realism through geometry, environment design, and sandworm anatomy while preserving the existing Three.js gameplay and post-processing pipeline.

## Milestones

### M1 — Wind-shaped terrain and organic sandworm foundation

**Status: Completed — browser review approved**

- Replace the mostly isotropic dune height field with wind-aligned, asymmetric dunes and finer near-field terrain detail.
- Add slope-aware sand coloring and improve the distant terrain's dune language.
- Replace the stacked cylinder worm body with a continuous tapered mesh, procedural surface detail, articulated posing, and a more organic mouth/head.
- After the first browser test, halve the previous pop-up height and use a recessed conical throat with four layers of 88 thin teeth. The latest revision widens the opening to 90% of the top body width and keeps the mouth static.
- Preserve the warning ring, attack timing, hit detection, debris hooks, and scene cleanup behavior.

**Completion criteria**

- [x] Deterministic terrain and geometry tests pass.
- [x] Syntax and diff checks pass.
- [x] Warning ring, attack timing, hit detection, debris hooks, and cleanup are preserved.
- [x] Browser visual review of the M1 wide static mouth — approved by the user.

### M2 — Composed environment and rock traversal

**Status: Completed — browser review approved**

- Cluster rocks and outcrops instead of scattering them uniformly.
- Use three angular rock types: boulders, flattened slabs, and tapered shards, plus buried rocks, arroyos, and natural rock landmarks.
- Remove dry vegetation and layered stratified formations after browser feedback.
- Add terrain and rock collision, with a grounded jump replacing dodge so the player can land on rocks.
- Keep repeated geometry instanced and deterministic.

### M3 — Dune-inspired environmental storytelling

**Status: Completed — browser review approved and verified by the user**

1. [x] Increase each playable dimension by 3x (520→1560 units; play bounds ±220→±660), with the distant terrain starting at ±780.
2. [x] Add a crashed spice harvester as a landmark. Use the gltf inside assets/dune__spice_harvester.zip — completed after browser approval
3. [x] Add an ornithopter that can be flown around. Use the gltf inside assets/atreides_ornithopter_from_dune.zip. This gltf includes an animation with several steps: take off, flight, and landing. The player should be able to walk up to the ornithopter and enter it by pressing E, which will move the camera to third person and begin the take off animation. Once it is in the air, the in-flight part of the animation should play. Getting close to the ground should trigger the landing animation. The handling of the ornithopter should be similar to a helicopter, but with easy handling and fly-by-wire characteristics that make it easy to handle.

### M4 — Ground-level sand movement and impact detailing

**Status: Implemented — browser screenshots reviewed; ground-detail polish applied**

Terrain shape

Scale hierarchy: Replace the uniform low ripples with large dunes roughly 5-50 m tall and spaced hundreds of metres apart. The existing small ripples should survive only as fine surface detail (centimetres high), ideally as a normal map rather than geometry.
Asymmetric profile: Each dune has a long, gentle windward slope of about 10–15 degrees and a short, steep leeward "slip face" at the angle of repose, about 32–34 degrees. The current ridges are symmetric, like sine waves, which is why they read as water ripples rather than dunes.
Sharp crests: The two slopes meet at a knife-edge crest line, not a rounded hump. The crest should be a visible crease in the surface.
Curved crest lines: Seen from above, crests should be sinuous and crescent-shaped, curving, branching and merging into one another. They should not run as near-parallel stripes.
One prevailing wind: Pick a single global wind direction. All slip faces should face downwind, and the small ripples should run perpendicular to
Irregular size and spacing: Vary dune height, width and spacing so that no repeating pattern is visible, with some dunes overlapping or climbing onto their neighbours. Leave flatter low areas between dunes, and place the rocks there, partly buried, rather than on slopes or crests.
Ripple placement: Fine ripples belong on the gentle windward slopes and the flats. Slip faces should be smooth, because avalanching sand erases ripples there.

Lighting and colour

Low sun: Place the sun low, about 15–25 degrees above the horizon, and roughly perpendicular to the crest lines, so one side of each crest is lit and the other falls into shadow. That contrast across the crest is what makes the dune shapes legible.
Sand colour: Desaturate the sand from vivid orange to a pale tan or beige. Lit faces should be a warm light gold, and shadowed faces a darker, slightly cooler brown.
Haze: Make the haze warm-toned and increase it gradually with distance. The mountains should appear as layered silhouettes, each more distant ridge paler than the one in front, and the sky should brighten warmly toward the sun rather than being flat grey-white.

### M5 — Visual verification and polish

**Status: In progress — screenshot review completed; final visual approval pending**

- Review the complete experience in a browser when one is available.
- Tune composition, scale, materials, and performance based on observed results.

### M4 implementation — 2026-12-31

- Replaced the repeating low ridges with a continuous warped dune field: large asymmetric profiles, sharp crests, curved/merging crest lines, and one global wind direction.
- Moved fine ripples to a wind-aligned normal map with a world-normal shader mask that smooths steep downwind slip faces. Rocks now search for low-slope sites and are partly buried.
- Aligned a low sun and sky, desaturated the sand palette, added exponential warm haze, and added three progressively paler mountain layers.
- **[tested]** Full `npm test`: 81 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed. Terrain mesh/collision alignment and distant-mesh seam tests pass.
- **[not tested]** Browser/WebGL visual review, shader compilation, and final composition/performance tuning; no browser is installed in this environment.

### Sand texture revision — 2026-12-31

- Replaced the strong regular ripple pattern with lower-contrast, warped ripple patches and finer grain.
- Added seamless multi-octave color mottling, sparse mineral flecks, independent color/normal tiling scales, and broad terrain color variation.
- Reduced the terrain normal-map strength while retaining the existing slip-face mask and collision behavior.
- **[tested]** Full `npm test`: 82 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review and shader compilation; no browser is installed in this environment.

### Inter-dune flat sand revision — 2026-12-31

- Kept the approved dune color and ripple maps unchanged.
- Added a separate procedural flat-ground modulation map with broad, irregular light/dark patches at multiple scales.
- Masked the modulation by world normal so nearly level ground between dunes receives the variation while sloping dune faces retain their existing appearance.
- **[tested]** Full `npm test`: 83 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review and shader compilation; no browser is installed in this environment.

### Browser screenshot review — 2027-01-01

- Reviewed the supplied aerial and ground-level screenshots. The aerial view shows the broad dune forms, warm haze, and layered horizon, but some crests still read as overly parallel.
- The ground view showed excessively regular, high-contrast ripples and insufficiently readable flat-ground patches.
- Reduced ripple normal strength and normal-map deviation, increased phase warping, and made ripple patches sparser and more disconnected. Increased the flat-only patch modulation while retaining its slope mask.
- Terrain height, gameplay, collision, audio, and debug behavior were not changed.
- **[tested]** Full `npm test`: 83 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed. The updated normal-map preview was inspected.
- **[not tested]** A new browser/WebGL review of this polish; final visual approval and terrain-crest tuning remain pending.

### Screenshot metadata and dust clouds — 2027-01-01

- Screenshot filenames now use the capture camera's timestamp, world X/Y/Z coordinates, yaw, and pitch, without the `arrakis` prefix.
- Replaced the sandworm's small ballistic points with a shared bounded pool of soft procedural cloud sprites. The eruption emits one expanding, fading burst without changing attack timing or damage.
- Added ground-hugging rotor-wash emissions during ornithopter liftoff and touchdown, and during flight within 8 units of the ground. Parked and high-altitude flight remain quiet.
- Dust uses depth testing, terrain clearance, fog, and a fixed particle capacity; gameplay, collision, audio, and debug controls are unchanged.
- **[tested]** Full `npm test`: 87 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed. The procedural cloud preview was inspected.
- **[not tested]** Browser/WebGL visual review and actual shader compilation; no browser is installed in this environment.

### Dust, burst audio, and flight refinements — 2027-01-01

- Enlarged the sandworm eruption into a dense ring at the warning-circle edge plus larger central clouds that conceal ground clipped by the worm.
- Added playback for the user-supplied `assets/sandworm_burst.wav` at 4× gain with distance attenuation; it starts on the same event as the first visible mouth and dust frame at 6.8 seconds.
- Restricted ornithopter dust to measured inner-wing and wing-tip positions. Independent per-wing emission accumulators keep both wings supplied even at low emission rates. Tip clouds are larger and receive more particles; no emitter is placed around the fuselage. The real animated glTF wing bounds were checked in Node.
- Changed all dust to the terrain's shared base sand color instead of the previous pale tint.
- Restored the previous ornithopter dive handling after review. Shift release and the five-second recovery ramp remain unchanged; the W + Shift restriction and immediate W-release momentum cancellation were reverted.
- Changed the sandworm's return into the ground to a cubic ease-out; the follow-up below doubles its duration while preserving the established 14.2-second attack and audio timelines.
- **[tested]** Full `npm test`: 90 passed, 0 failed. Focused ornithopter/soundscape tests: 26 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review, shader compilation, and listening review of the new WAV; no browser is installed in this environment.

### Sandworm return, gain, and clipping-dust follow-up — 2027-01-01

- Doubled the return's cubic ease-out duration from 0.9 to 1.8 animation seconds (3.6 real-time seconds). The visible worm now disappears at 13.0 seconds; the established 14.2-second eruption playback and attack duration are unchanged.
- Increased `sandworm_burst.wav` to 4× gain while retaining inverse-distance attenuation.
- Expanded the initial central dust to the complete body footprint and added bounded ring/interior emissions while the body intersects the terrain during rise and return. Emissions stop after the body is underground or the worm disappears.
- **[tested]** Full `npm test`: 91 passed, 0 failed. Focused worm/soundscape tests: 11 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review and audio listening review; no browser is installed in this environment.

### Ease-in-circ return and denser clipping dust — 2027-01-01

- Replaced the return's cubic ease-out with an ease-in-circ curve over the same 1.8 animation seconds (3.6 real-time seconds), so the descent starts gently and accelerates into the sand without changing attack or audio timing.
- Increased the initial ring/central clouds from 128/64 to 192/96, and continuous ring/interior emissions from 6/4 particles per batch to 12/10 with a shorter 0.14-second interval, larger sizes, higher opacity, and longer lifetimes.
- Raised the shared bounded dust pool from 320 to 1024 sprites so the dense sandworm layers are not immediately recycled.
- **[tested]** Full `npm test`: 92 passed, 0 failed. Focused worm/dust tests: 11 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review of the denser dust and return curve; no browser is installed in this environment.

### Warning marker and attack shake — 2027-01-01

- Removed the sandworm's ground warning rings and disk while retaining the directional HUD warning text.
- Kept the established one-shot attack-radius and line-of-sight damage behavior; the attempted mesh-collision/BVH changes were reverted.
- Added distance-attenuated on-foot camera shake: gentle with the eruption audio, a peak at the 6.8-second mouth burst, a gradual settle, and zero intensity at the 13.0-second disappearance. Ornithopter and debug free-flight cameras do not receive it.
- **[tested]** Full `npm test`: 93 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review of the marker removal and shake, and audio listening review; no browser is installed in this environment.

### Ornithopter zoom, audio, dive reversal, and materials — 2027-01-01

- Added mouse-wheel zoom to the ornithopter's third-person camera, with exponential scrolling, a 24-unit default, and 10–60 unit limits. Pixel, line, and page wheel deltas are normalized; walking and debug free-flight controls are unchanged.
- Added camera-distance attenuation to startup, flight, and landing audio using the same aircraft pivot as the camera look target. The default view has unity distance gain, closer views are louder, distant views are quieter, and newly started clips retain the current attenuation. Flight playback rate remains fixed.
- Made opposing horizontal input cancel the old heading's dive-recovery ramp and brake existing momentum before reverse thrust crosses zero. Continuing along the current heading retains the established five-second recovery ramp and 72-unit/s dive cap.
- Reviewed the supplied dark-aircraft screenshot and inspected the real glTF: its materials are approximately 83–88% metallic without an environment map. Capped aircraft metalness at 0.2, raised roughness to at least 0.78, and reduced supported specular intensity to 0.35 to restore diffuse illumination and soften highlights without changing textures or geometry.
- **[tested]** Full `npm test`: 96 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL review of zoom, illumination, and dive feel, and audio listening review of distance attenuation; no browser is installed in this environment.

### Atmospheric particles, footsteps, dust variation, shake, and aircraft brightness — 2027-01-01

- Removed the atmospheric sand-point field and horizontal wind-streak lines, including their per-frame geometry updates. Wind ambience and all gameplay dust emitters remain unchanged.
- Halved walk and run footstep gain from 0.375 to 0.1875, leaving wind, eruption, burst, and ornithopter audio unchanged.
- Confirmed the existing dust emitter already randomizes every cloud's initial size independently to 70–130% of its base size (±30%). Added a regression test for the bounds and visible variation rather than applying a second randomizer.
- Doubled the final sandworm camera-shake amplitude while preserving its warning, peak, settling, fade-out, and distance-attenuation curves. Ornithopter and debug free-flight cameras remain unaffected.
- Added a 0.25 albedo-matched emissive lift to ornithopter materials to brighten shadowed panels further. Metalness remains capped at the previous 0.2 value, roughness and specular settings are unchanged, and source textures and geometry are preserved.
- **[tested]** Full `npm test`: 97 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL review of particle removal and aircraft brightness, and audio listening review of footstep gain and sandworm shake feel; no browser is installed in this environment.

### Sandworm shake, textured aircraft brightness, and level takeoff — 2027-01-01

- Doubled the sandworm screen-shake amplitude again, making the final curve four times the original intensity while preserving its warning, peak, settling, fade-out, and distance attenuation.
- Reviewed the new white-washed aircraft screenshot. The previous emissive lift used an untextured white emissive color; it is now modulated by each material's base-color map so painted panel detail remains visible. Metalness, roughness, specular settings, geometry, and source textures are unchanged.
- Replaced the liftoff pitch bump and held takeoff tilt with smooth pitch/roll interpolation to level throughout the five-second liftoff phase. The flight transition now starts at zero pitch and roll, including when startup audio holds the final liftoff pose.
- **[tested]** Full `npm test`: 98 passed, 0 failed. JavaScript syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review of aircraft brightness and takeoff leveling, and audio/visual listening review of the stronger shake; no browser is installed in this environment.

## Verification notes

### M1 — 2026-12-29

- **[tested]** `npm test`: 14 passed, 0 failed.
- **[tested]** `node --check` passed for `src/main.js`, `src/terrain.js`, `src/worm.js`, and `server.js`.
- **[tested]** `git diff --check` passed.
- **[tested]** The game, terrain module, and worm module returned HTTP 200 from the local server.
- **[not tested]** Browser/WebGL visual review; no browser is installed in this environment.

### M1 wide static mouth — 2026-12-29

- The user requested a wider mouth and removal of the mouth animations.
- **[tested]** The opening diameter is 90% of the top body width at rest; four tooth layers contain 88 thin teeth.
- **[tested]** Mouth scale remains `[1, 1, 1]` throughout the warning, rise, and later attack frames; the closure method was removed.
- **[tested]** Pop-up height remains 31% of `FULL_POP_UP_HEIGHT`, half the previous 62% setting.
- **[tested]** `npm test`: 14 passed, 0 failed; syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review of the revision; no browser is installed in this environment.

M1 wide static mouth revision was approved by the user. M2 is now implemented; M3 remains blocked until the M2 browser test is completed.

### M2 revision — 2026-12-29

- Removed dry vegetation and layered stratified formations after the user's browser feedback.
- Added angular boulder, flattened slab, and tapered shard geometries with deterministic instancing and collision bounds based on transformed rock vertices.
- Retained the original cluster placement, three natural rock landmarks, and the two shallow winding arroyos.
- Matched the shared height sampler to the rendered terrain triangles so the player, scenery, and worm markers stay aligned with visible sand.
- Replaced dodge and its invulnerability state with grounded jumping, gravity, terrain landing, horizontal rock collision, and rock-top landing.
- **[tested]** `npm test`: 20 passed, 0 failed, including terrain-mesh alignment, terrain landing, rock blocking, and jumping onto a rock.
- **[tested]** Syntax checks for `src/main.js`, `src/terrain.js`, `src/environment.js`, `src/game-logic.js`, `src/worm.js`, and `server.js` passed; `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review of this revision; no browser is installed in this environment.

M2 revision is implemented and awaiting browser review. M3 has not been started.

### M2 collision follow-up — 2026-12-30

- Removed the overlapping distant-terrain surface from the playable square by building a surrounding ring. This eliminates the untextured patches that could appear above dune valleys and leave the player without matching collision.
- Updated airborne support resolution so movement into rising sand cannot clip through it while jumping or falling; play-area clamping remains active during jumps.
- **[tested]** `npm test`: 23 passed, 0 failed, including distant-terrain overlap, rising-sand collision, and jump bounds regressions.
- **[tested]** Raycast sampling found no distant-terrain hits or overlaps in the play area; a 20,000-case movement simulation found no terrain clipping or play-area escapes.
- **[not tested]** Browser/WebGL visual review; no browser is installed in this environment.

### M2 northern mountain range — 2026-12-30

- Added a huge deterministic desert mountain range beyond the northern play boundary, with multiple ridged peaks, warm sand/rock vertex colors, and no external assets.
- Extended the fog distance so the range remains visible as an atmospheric silhouette when the character faces north.
- **[tested]** `npm test`: 25 passed, 0 failed, including deterministic geometry and spawn-view peak visibility checks.
- **[tested]** Syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review; no browser is installed in this environment.

### M2 mountain-range revision — 2026-12-30

- Reduced the highest peaks from approximately 235 to 116 units and added stronger peak/valley variation along the range.
- Tapered both ends below the surrounding terrain to avoid a continuous wall-like silhouette.
- **[tested]** `npm test`: 26 passed, 0 failed, including half-height, end-taper, variation, and north-view visibility checks.
- **[tested]** Syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review; no browser is installed in this environment.

### M2 terrain seam follow-up — 2026-12-30

- Matched every detailed playable-terrain vertex along the distant ring's cutout edges, eliminating coarse-edge interpolation that caused visible clipping.
- **[tested]** Seam raycasts on all four edges found a maximum discrepancy below 0.00001 units; `npm test`: 27 passed, 0 failed, including the new shared-edge regression.
- **[tested]** Syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review; no browser is installed in this environment.

### Sandworm glTF replacement — 2026-12-30

- Replaced the procedural body and mouth with the supplied Dune Sandworm glTF, its local geometry buffer, and its four textures.
- Rotated the model upright, centered it, scaled it to the attack radius, and kept its long body below the visible pop-up. The source has no animation clips.
- Preserved warning rings, attack timing, hit detection, debris hooks, dust, and scene cleanup. Each attack owns cloned mesh resources and reuses the loaded template safely.
- **[tested]** Offline archive triage found no executable files or agent configuration; glTF buffer/accessor bounds and PNG chunk checks passed. The model is licensed CC-BY-4.0 by solodovnykov; attribution and the original license notice are included.
- **[tested]** `npm test`: 29 passed, 0 failed, including glTF normalization, skinned-clone behavior, attack timing, and cleanup.
- **[tested]** The real glTF was parsed with textures disabled for the Node inspection; normalized bounds and a five-mesh skinned clone update/dispose check passed.
- **[tested]** Syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review; no browser is installed in this environment. M3 has not been started.

### Asset server follow-up — 2026-12-30

- Broadened the static route to `/assets/` and added explicit `.gltf`, `.glb`, and `.bin` MIME types.
- **[tested]** Restarted the repo-local server; the sandworm glTF, geometry buffer, PNG, and a temporary GLB check all returned HTTP 200 with the expected content types.

### M3 sub-task 1 — expanded playable world — 2026-12-30

- Increased each detailed-terrain dimension from 520 to 1560 units and each movement bound from ±220 to ±660, preserving the original terrain vertex spacing with 720 segments.
- Moved the distant-terrain cutout to ±780 and extended its outer ring to ±1800.
- Moved the northern mountain range beyond the expanded detailed terrain and extended the camera far plane and fog distance to keep it visible.
- **[tested]** Targeted terrain and mountain tests: 12 passed, 0 failed, including shared-edge alignment and spawn-view mountain visibility.
- **[tested]** Full `npm test`: 30 passed, 0 failed; syntax checks and `git diff --check` passed. The game, terrain module, and sandworm asset returned HTTP 200.
- **[not tested]** Browser/WebGL visual review; the expanded world and relocated mountain range still need browser approval. M3 sub-tasks 2–3 have not been started.

### Rock collision and distant dunes — 2026-12-30

- Replaced world-axis-aligned rock collision and landing boxes with transformed triangle colliders. Side collision now follows the visible rock surfaces, and landing samples the actual triangles instead of a rectangular maximum height.
- Retained compatibility with plain box colliders used by the original movement tests.
- Added five broad, low, smooth dune ridges to the surrounding height field, with increased distant-terrain resolution. The approved mountain range is unchanged.
- **[tested]** Full `npm test`: 33 passed, 0 failed, including empty-AABB collision, triangle landing, dune, mountain, and terrain-seam regressions.
- **[tested]** Real environment inspection found 172 rocks and 7,756 finite triangles; 600 movement updates completed successfully.
- **[not tested]** Browser/WebGL review of collision feel and the new distant-dune silhouettes. M3 sub-tasks 2–3 have not been started.

### M3 sub-task 2 — crashed spice harvester — 2026-12-30

- Added the supplied DUNE – Spice Harvester glTF as a permanent landmark west of the spawn area. The model is normalized to 42 units long, tilted, and partially buried; a transformed 12-triangle oriented hull supports blocking and landing without iterating over the visual mesh.
- Offline archive triage found no executable files, unsafe paths, or agent configuration. The source is licensed CC-BY-4.0 by JamesDo; attribution and the original notice are included at `assets/spice-harvester/license.txt`.
- The original archive contains 2,041,444 triangles and a 327.8 MB buffer. Created a browser-friendly offline derivative with 298,931 triangles in seven material batches, a 24.5 MB buffer, and five base-color textures. The derivative retains the source attribution and is local; no runtime network assets or new dependencies were added.
- **[tested]** Real optimized glTF parsed with textures disabled for Node inspection: seven meshes, 298,931 finite triangles, unit-length normals, normalized bounds of 42×11.87×28.05 units, and a valid 12-triangle hull.
- Corrected triangle-edge distance handling and added bounded movement substeps plus previous-side resolution so large movement steps cannot tunnel through the harvester hull or existing rock triangles. Closed harvester hulls escape initial interior penetration through the nearest face; open rock triangles retain exact empty-corner behavior.
- **[tested]** Full `npm test`: 38 passed, 0 failed, including harvester normalization, terrain placement, hull landing, shallow/deep collision, and local asset manifest regressions.
- **[tested]** Real-environment movement inspection covered 172 rock colliders plus the 12-triangle harvester hull; 600 updates completed in 2.9 ms with finite positions.
- **[tested]** Syntax checks, `git diff --check`, real glTF parsing, and HTTP checks passed. The game, glTF, binary, and JPEG texture routes returned 200 with the expected content types.
- **[not tested]** Browser/WebGL visual review of the harvester’s scale, crash pose, textures, and collision feel. M3 sub-task 3 has not been started.

### Harvester landing and sandworm cover — 2026-12-30

- Increased grounded jump speed from 10 to 24 so the player can reach the harvester roof; gravity, grounded-only jumping, and triangle-based landing rules are unchanged.
- Added a convex XZ outline for the closed harvester hull to keep side collision reliable with its tilted pose, while retaining the oriented triangles for landing support.
- Preserved attack timing, warning rings, debris, and horizontal hit radius. A hit now also requires line of sight from the worm’s terrain-level visual target to the player’s mid-body; rock triangles and the harvester hull block that segment.
- Added regressions for ground-to-roof jumps, tilted-hull landing, triangle occlusion, elevated sight lines, and the crashed harvester blocking an attack through its hull.
- **[tested]** Real optimized glTF inspection passed: a grounded jump landed on the harvester at approximately Y=13.99, and a terrain-level attack ray through its hull was blocked.
- **[tested]** Full `npm test`: 43 passed, 0 failed. Syntax checks and `git diff --check` passed. A 600-update real-environment movement inspection remained finite and completed in 4.7 ms.
- **[not tested]** Browser/WebGL visual review of jump feel, hull alignment, and attack occlusion; no browser is installed in this environment.

### Jump height revision — 2026-12-30

- Restored the original jump-velocity basis of 10 and increased the original jump **height** by 10%, rather than increasing velocity by 10%. With gravity unchanged at 18, `JUMP_SPEED` is now `10 × √1.1` (approximately 10.488), giving a continuous apex of approximately 3.056 instead of 2.778 units.
- Removed the previous high-arc harvester-roof expectation. The full-size harvester roof is above the normal jump arc; hull collision, landing support, and sandworm occlusion are unchanged.
- Updated the jump-height and low-hull landing regressions accordingly.
- **[tested]** Full `npm test`: 43 passed, 0 failed. Syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL review of the revised jump feel; no browser is installed in this environment.

### Harvester approach rocks — 2026-12-30

- Added six deterministic, flat-topped rocks behind the harvester along its rear axis. Their tops rise in small increments, and the last rock sits beside the rear roof edge so the route works with the revised jump height.
- Reused the environment's instanced rock material and triangle collider generation. The environment now has 178 rock colliders: the existing 172 plus six approach rocks, all included in movement and sandworm line-of-sight checks.
- Corrected closed-hull edge handling by sampling slightly ahead along movement when a candidate point is just outside the hull. This lets a player above a lower rear roof cross the player-radius boundary without weakening side collision below the roof.
- **[tested]** Real optimized glTF route simulation landed on all six approach rocks and then on the harvester roof at approximately `(-204.30, 9.17, 59.46)`. A permanent movement-solver regression now checks the same ground-to-roof sequence using the actual rock instances and hull.
- **[tested]** Full `npm test`: 45 passed, 0 failed. Syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review of the approach rocks and final roof jump; no browser is installed in this environment.

### Harvester dune replacement — 2026-12-30

- Removed the six harvester approach rocks and their colliders, restoring the environment to 172 rock colliders.
- Added a broad, asymmetric sand dune in the same rear approach area. Its smooth crest and lee slope are part of the main terrain height function, so the rendered sand and player support use the same surface without a separate rock collider.
- Moved the shared harvester placement constants into `src/sites.js` so terrain shaping and harvester placement stay aligned without a circular import. The dune ends before the harvester origin, preserving its original terrain placement.
- Preserved the closed-hull roof-edge handling and verified a simulated route from the dune to the rear roof. Other rock collision and attack line-of-sight behavior, warning rings, timing, debris, and cleanup remain unchanged.
- **[tested]** Full `npm test`: 46 passed, 0 failed. Syntax checks and `git diff --check` passed, including dune shape, terrain-mesh alignment, and roof-route regressions.
- **[not tested]** Browser/WebGL visual review of the dune’s shape and the final roof jump; no browser is installed in this environment.

### M3 sub-task 3 — flyable ornithopter — 2026-12-30

- Marked M3 sub-task 2 completed following the user’s browser approval. Added the supplied Atreides ornithopter north of spawn with proximal **E** entry, third-person camera, takeoff, looping flight, manual landing, and automatic low-altitude landing.
- Flight uses smooth fly-by-wire thrust, turning, climb/descent, attitude damping, terrain-following altitude limits, and play-area bounds. The parked aircraft blocks walking but is deliberately excluded from sandworm occlusion so existing attack behavior is preserved.
- Split the source’s single 33.7917-second, 59-channel animation into boundary-sampled takeoff, flight, and landing segments without dropping joint tracks. The skinned model retains 177,791 triangles and 46 joints.
- Offline archive triage found only the glTF, geometry buffer, textures, and license; no executable files, unsafe paths, or agent configuration. The source is licensed CC-BY-4.0 by sanchello; attribution and the original notice are included at `assets/ornithopter/license.txt`.
- Created a 19.3 MB local derivative from the 179.1 MB unpacked source: five 1024px base-color textures, with normal and metallic-roughness maps replaced by average constant PBR factors. Geometry, skinning, and animation are preserved; no project dependency was added. Pillow 11.3.0 was used only as a temporary offline tool in `/tmp/opencode`.
- **[tested]** Real optimized glTF parsed in Node with textures disabled: animation segments, normalization, takeoff, and vehicle creation passed. Animation-phase inspection found the blade/leg transitions in the expected takeoff and landing intervals. Synthetic flight regressions cover controls, automatic landing, manual landing, and collider finiteness.
- **[tested]** Full `npm test`: 50 passed, 0 failed. Syntax checks and `git diff --check` passed. On isolated port 3001, the game, flight module, glTF, binary, PNG, and license routes all returned HTTP 200 with the expected content types.
- **[not tested]** Browser/WebGL visual review of the model orientation, animation transitions, third-person camera, and flight feel; no browser is installed in this environment.

### Ornithopter flight revision — 2026-12-30

- Replaced the full-model rectangular collider with a convex hull generated from the skinned `MAIN.001` fuselage meshes at the landed pose. The moving `BLADES` wing meshes are excluded; the real hull has 444 triangles and a 14-point side outline instead of the former full-span box.
- Added mouse orbit look to the third-person camera. The view follows the aircraft heading by default while preserving the player's look offset, and flight controls remain independent of the camera.
- Split the source animation into start (0–7s), liftoff (7–15s), flying (15–18s), touchdown (18–28s), and power-down (28–34s). Start and liftoff lock controls for 15 seconds; only the flying segment repeats during flight. Low altitude no longer starts an animation and instead shows **Press E to land** when landing is available.
- Touchdown now returns the player to walking and starts power-down after exit. The aircraft continues updating on foot, and re-entry remains locked until power-down completes. Nearby ready and low-altitude prompts use the requested **Press E to pilot** and **Press E to land** text.
- **[tested]** Full `npm test`: 51 passed, 0 failed, including real glTF parsing, five-stage timing, controls lock, prompt-only landing, power-down re-entry lock, and movement tests showing wing areas remain walkable while the fuselage blocks.
- **[tested]** Syntax checks and `git diff --check` passed. On isolated port 3002, the game, flight module, `ConvexGeometry` addon, glTF, binary, PNG, and license routes all returned HTTP 200 with the expected content types. Browser/WebGL visual review of the revised hull, camera orbit, prompts, and animation transitions remains **not tested** because no browser is installed.

### Ornithopter feedback revision — 2026-12-30

- Revised the animation boundaries to start (0–7s), liftoff (7–16s), flying (16–18s), touchdown (18–28s), and power-down (28–34s). Controls now unlock at 16 seconds; touchdown and power-down boundaries remain unchanged.
- Entering the ornithopter clears active sandworm visuals, pauses attack scheduling, and blocks player damage. The remaining attack timer resumes after the player exits and touchdown returns control to walking.
- Added `stats.js` GPU draw-call, average JavaScript frame-time, and JavaScript heap panels, plus GPU renderer identification where the browser exposes it. Web pages do not expose true GPU/CPU utilization or total system RAM, so these browser-side proxies are labeled accordingly in the monitor tooltip and README.
- Changed the alpha-blended `MAIN.001` fuselage to opaque alpha-cutout rendering with depth writing enabled, and explicitly enabled depth testing for wind, streaks, and sandworm dust. This places the fuselage in the opaque pass so transparent particles are occluded by it.
- Coupled forward airspeed to smoothed pitch: nose-up climbing reduces airspeed, while nose-down descent increases it, with bounded response to avoid abrupt speed changes.
- **[tested]** Full `npm test`: 52 passed, 0 failed, including real glTF stage timing, opaque fuselage material state, and comparative climb/descent airspeed regressions. Syntax checks and `git diff --check` passed.
- **[tested]** On isolated port 3003, the game, flight and worm modules, `stats.js`, `ConvexGeometry`, glTF, binary, PNG, and license routes all returned HTTP 200 with the expected content types.
- **[not tested]** Browser/WebGL review of particle occlusion, the revised animation transition, attack resumption, flight feel, and the new stats panels remains pending because no browser is installed. Actual GPU utilization and total system RAM cannot be measured by these web APIs.

### Ornithopter timing and descent adjustment — 2026-12-30

- Moved the start/liftoff boundary to 11 seconds: start is now 0–11s and liftoff is 11–16s. Flying remains 16–18s and all later boundaries are unchanged.
- Increased nose-down descent airspeed response and target airspeed while preserving the existing climb behavior.
- **[tested]** Full `npm test`: 52 passed, 0 failed. Syntax checks and `git diff --check` passed. On isolated port 3004, the game, flight module, glTF, and binary routes returned HTTP 200. Browser/WebGL flight-feel review remains **not tested** because no browser is installed.

### Ornithopter speed and camera pivot — 2026-12-30

- Increased base forward flight speed by 50%, from 24 to 36 units/s, while retaining the pitch-dependent climb/descent handling.
- Added landed and flying camera pivots measured from the model's rotor-hub/wing meshes. The third-person camera now orbits those wing-centered points instead of the aircraft origin, with smooth pivot blending during liftoff and touchdown.
- **[tested]** Full `npm test`: 53 passed, 0 failed, including real glTF flying-pose pivot sampling, camera world-space transforms, and increased-speed regressions. Syntax checks and `git diff --check` passed. On isolated port 3005, the game, flight module, glTF, and binary routes returned HTTP 200.
- **[not tested]** Browser/WebGL review of the new camera composition and higher-speed handling remains pending because no browser is installed.

### Ornithopter collision, landing, and dust attacks — 2026-12-31

- Added speed and altitude-above-ground instruments during flight while preserving the established stage timing, descent response, camera orbit, and prompt-driven manual landing.
- Reused the player's rock and crashed-harvester colliders for the aircraft. Added animation-aware port/starboard wing boxes, triangle narrow-phase contact, closed-hull containment checks, and previous-to-current motion rollback for side impacts so rotated harvester AABB corners do not create phantom obstacles.
- Added surface-aligned parking and landing with a 10° combined-tilt cap, 0.35 units of leg allowance, wing clearance, and support on terrain or collision geometry during parked, touchdown, and power-down states. Spawn selection now requires a naturally safe pose rather than disguising a steep site with clamped attitude.
- Replaced sandworm pop-up rendering with warning rings, 240 soft dust particles, and an expanding fading billboard cloud. The cloud is 56 units wide versus the harvester's 42-unit length; attacks use 18–26 second cooldowns with at most one active warning. Stationary players cancel unstruck warnings and cannot take strike damage.
- Added safe player-exit search with no unchecked fallback; obstructed exits remain in the cockpit and retry. The walker retains fuselage-only aircraft collision, while exit validation checks the full animated hull.
- **[tested]** Full `npm test`: 62 passed, 0 failed. Syntax checks and `git diff --check` passed.
- **[tested]** Real ornithopter/environment inspection found a naturally safe spawn and completed takeoff, manual touchdown, power-down, and parked support checks with finite transforms and no residual terrain penetration. A 120-frame real-asset flight benchmark completed with finite poses, and approaches from four directions were stopped by the real harvester hull.
- **[not tested]** Browser/WebGL visual, dust-effect, performance, and handling review remains pending because no browser is installed.

- M1 and M2 originally required no external textures, HDRIs, or models. The sandworm, harvester, and ornithopter glTFs are separately reviewed external assets with their licenses and attribution included.

### Restored sandworm popups — 2026-12-31

- Restored the textured glTF sandworm, its original rise/fall animation, mouth light, and dust instead of the dust-only cloud.
- Doubled the pre-dust worm and strike-area dimensions: 16.4-unit attack radius, 32.8-unit worm diameter, and 64-unit popup volume. Retained the 18–26 second cooldown and one-active-warning limit.
- Standing still now suppresses only new attacks. Existing warnings and eruptions continue, including strike damage against a stationary player.
- **[tested]** Full `npm test`: 62 passed, 0 failed. Focused worm and game-logic tests passed (19 tests). Syntax checks and `git diff --check` passed.
- **[tested]** The real sandworm glTF loaded, normalized, cloned, and produced a visible finite popup transform in Node.
- **[not tested]** Browser/WebGL visual review of the restored popup and its 2× scale remains pending because no browser is installed.

### Larger slower sandworm and motion-based ornithopter flapping — 2026-12-31

- Increased the sandworm popup to 1.5× its previous restored size (3× the pre-dust version): 24.6-unit attack radius, 49.2-unit worm diameter, and 96-unit popup volume. Dust spread and related visual dimensions scale with it.
- Slowed the sandworm's complete visual timeline to 0.5× playback. The real-time warning is now 6.4 seconds and the attack duration is 13 seconds; the independent 18–26 second spawn cooldown and stationary-player hit behavior are retained.
- Replaced airspeed-proportional ornithopter flapping with explicit motion rates: 1× for hovering or gaining altitude, 1.25× for level horizontal movement, and 1.5× for a dive. Vertical motion takes priority over horizontal momentum.
- **[tested]** Full `npm test`: 62 passed, 0 failed. Syntax checks for the changed JavaScript files and `git diff --check` passed.
- **[tested]** The real sandworm glTF produced a visible finite popup with approximately 47.8032-unit width and 49.2-unit depth.
- **[not tested]** Browser/WebGL visual review of the larger, slower worm and the revised flight animation remains pending because no browser is installed.

### Dive speed and hover strafing — 2026-12-31

- Increased ornithopter dive acceleration to a smooth target of twice normal flight speed, with a hard cap of 72 units/s on the combined forward and vertical velocity (normal flight speed is 36 units/s).
- When neither W nor S is held, A/D now translate the aircraft left/right relative to its heading instead of turning it. Holding W or S preserves the existing A/D turning behavior, and strafing uses the same collision and movement solver as forward flight.
- Added regressions for sustained dive speed, the combined-speed cap, hover strafing in both directions, and turning with W or S held.
- **[tested]** Full `npm test`: 63 passed, 0 failed. Syntax checks for the changed JavaScript files and `git diff --check` passed.
- **[not tested]** Browser/WebGL review of dive feel and hover strafing remains pending because no browser is installed.

### Slower nose-down acceleration — 2026-12-31

- Halved the ornithopter's response rate during a dive, doubling the exponential acceleration time constant while preserving the 72 units/s maximum total speed and all hover-strafing controls.
- Added a numerical early-ramp regression as well as the existing sustained-dive and speed-cap checks.
- **[tested]** Full `npm test`: 63 passed, 0 failed. Syntax checks for the changed JavaScript files and `git diff --check` passed.
- **[not tested]** Browser/WebGL review of the slower acceleration remains pending because no browser is installed.

### Slower post-dive recovery — 2026-12-31

- Halved the ornithopter's response rate while horizontal speed remains above normal after a dive, doubling the exponential recovery time constant without changing the 72 units/s dive cap or ordinary acceleration from rest.
- Added a numerical recovery-ramp regression and updated the flight documentation.
- **[tested]** Full `npm test`: 64 passed, 0 failed. Syntax checks for the changed JavaScript files and `git diff --check` passed.
- **[not tested]** Browser/WebGL review of the slower recovery remains pending because no browser is installed.

### Five-second Shift-release recovery — 2026-12-31

- Replaced exponential post-dive recovery with a timed linear ramp that starts on the Shift release frame. From a full dive, total speed decreases from 72 units/s to 35 units/s over five seconds, matching the HUD's total-velocity readout.
- Pressing Shift again cancels recovery and resumes diving; landing, entry, and reset clear recovery state. Existing collision, vertical-motion, turning, and strafing paths remain in use.
- Added a regression checking immediate slowing, the 53.5-unit/s midpoint at 2.5 seconds, and the 35-unit/s endpoint at five seconds.
- **[tested]** Full `npm test`: 64 passed, 0 failed. Syntax checks for the changed JavaScript files and `git diff --check` passed.
- **[not tested]** Browser/WebGL review of the timed recovery remains pending because no browser is installed.

### M3 completion verification — 2026-12-31

- User browser review: “Tested, looks good.” M3 is complete and verified; M4 is ready for the next instruction.

### Ornithopter sound — 2026-12-31

- Added exclusive Web Audio playback for `ornithopter_start.wav`, `ornithopter_flight.wav`, and `ornithopter_landing.wav`; starting a clip stops the previous source.
- Combined the two-second flight animation into three passes matching the six-second flight loop. Animation and audio share the existing 1×, 1.25×, and 1.5× motion-dependent playback rates.
- Landing requests let the current flight loop finish before touchdown and landing audio begin. A longer landing clip holds the final pose and keeps the aircraft/player locked until both it and the touchdown animation finish.
- Added fake-Web-Audio regressions for clip exclusivity, long startup clips, loop-boundary landing, and the extended landing lock. Audio suspends and resumes with the game clock.
- Moved the supplied clips into `assets/` at the loader's paths and verified their durations with Python's standard-library WAV reader: start 16.000 s, flight 6.000 s, landing 14.296812 s.
- **[tested]** Full `npm test`: 67 passed, 0 failed. Syntax checks for changed JavaScript files and `git diff --check` passed.
- **[blocked]** The account rules prohibit committing binary files, so the WAV binaries remain untracked locally and are not included in the code commit. They are present at the correct paths for local browser testing.
- **[not tested]** Actual WAV playback and browser review; no browser is installed.

### Ornithopter audio refinements — 2026-12-31

- Prevented the startup source from being explicitly stopped at the takeoff/flight handoff; it now ends naturally before the fixed-rate flight loop begins, while active clips still stop before a new clip starts.
- Removed velocity and hover-dependent playback-rate changes from flight audio. The three-pass wing animation retains the 1×, 1.25×, and 1.5× motion-dependent rates, but the flight sound remains at 1×.
- Power-down now follows touchdown immediately. The player remains in the cockpit until both the power-down animation and landing audio finish; the main loop exits only on the vehicle's final `ready` event.
- Added regressions for natural startup handoff, fixed flight-audio rate across motion states, and landing audio outlasting power-down.
- The user committed the three WAV files in `0ec2ede` (`Add ornithopter sound files`).
- **[tested]** Full `npm test`: 68 passed, 0 failed. Syntax checks for changed JavaScript files and `git diff --check` passed.
- **[not tested]** Actual browser audio playback and cockpit-exit review; no browser is installed.

### Ornithopter flight audio level — 2026-12-31

- Added per-clip Web Audio `GainNode` routing. Flight audio defaults to 0.5 gain, while startup and landing remain at unity gain; the WAV files and flight playback rate are unchanged.
- The 0.5 gain lowers flight RMS from approximately −8.29 to −14.31 dBFS, close to the measured startup ending and landing beginning. Those reference regions differ slightly, so this is a balanced transition level rather than an exact match to both.
- Added fake-Web-Audio assertions for the flight gain and unchanged startup/landing gain.
- **[tested]** Full `npm test`: 68 passed, 0 failed. Syntax checks and `git diff --check` passed.
- **[not tested]** Browser listening review; no browser is installed.

### Soundscape effects — 2026-12-31

- Added independent Web Audio channels for the supplied wind, walk, run, and sandworm-eruption clips. Wind loops during active play, fades out during takeoff, stays silent in flight, fades in with touchdown, and returns to unity gain at touchdown.
- Walk and run loops play only for actual grounded movement at 0.75 gain and replace one another rather than overlapping. Sandworm eruption starts with the warning circle and uses inverse-distance gain from the player.
- Preserved the worm's existing visual timeline. Its popup disappears at 11.2 seconds; the 12-second eruption source is time-stretched to 14.2 seconds, and the attack sequence is extended to 14.2 seconds so audio ends three seconds after disappearance.
- Added fake-Web-Audio and worm-timeline regressions. **[tested]** Full `npm test`: 72 passed, 0 failed; syntax checks and `git diff --check` passed.
- **[not tested]** Browser listening review and audible fade/distance tuning; no browser is installed.

### Sound effect gain adjustment — 2026-12-31

- Increased sandworm eruption gain by 50% (1.5× the previous distance-based gain), allowing Web Audio gain above unity instead of clamping it to 1.
- Reduced walk and run footstep gain by 50% relative to the original 0.75 gain, resulting in 0.375 gain for both loops.
- Updated gain regressions and documentation. **[tested]** Full `npm test`: 72 passed, 0 failed; syntax checks and `git diff --check` passed.
- **[not tested]** Browser listening review; no browser is installed.

### Screenshot and debug tools — 2026-12-31

- Added an Esc-menu screenshot button that captures the WebGL canvas immediately after post-processing and downloads a timestamped PNG through the browser's normal download flow. Stats.js, HUD, and pause UI are not part of the canvas capture.
- Added independent debug options for a separate no-gravity/no-collision free-flight camera, world-coordinate readout, and triangle/box collision wireframes. Free flight leaves the underlying player and ornithopter state untouched and pauses attack/debris advancement while active.
- Coordinate readout includes X/Y/Z, yaw, pitch, and grounded/airborne or ornithopter state. Collision overlay includes static rock/harvester hulls and refreshed animated ornithopter hulls.
- Added pure helper and Three.js regression coverage for movement, formatting, screenshot download, and collision lines. **[tested]** Full `npm test`: 78 passed, 0 failed; syntax checks and `git diff --check` passed.
- **[not tested]** Browser pointer-lock, download, and visual overlay review; no browser is installed.

- Any future external asset requires a separate license and safety review.

### Force-based ornithopter flight — 2027-01-01

- Replaced the target-velocity servo with a small pure dynamics module using gravity, collective lift, quadratic/linear drag, bounded thrust and braking, and damped angular dynamics. The 36/72-unit/s values are tuning references rather than assigned velocities.
- Preserved the animation state machine, scroll-wheel zoom, distance-dependent audio, and motion-based wing animation. Added bounded flight substeps, continuous takeoff handoff, safe slow/level landing gates with a momentum-retaining flare, and normal-based contact/boundary response.
- Added deterministic tests for energy, drag, reversal, climb/dive, turning authority, orientation consistency, contacts, landing, and 30/60/144 Hz behavior. Updated the README, flight investigation, and HUD landing reasons.
- **[tested]** Full `npm test`: 110 passed, 0 failed. Syntax checks for the changed JavaScript files and `git diff --check` passed. Synthetic real-vehicle probes remained finite and showed force-based climb, dive, reversal, and boundary behavior.
- **[not tested]** Browser/WebGL visual, handling, and audio review remains pending because no browser is installed. No dependencies were added.

### Ornithopter handling and ground-contact follow-up — 2027-01-01

- Doubled forward/reverse and strafe thrust, increased dive thrust correspondingly, and doubled climb assistance. The 36/72-unit/s figures remain tuning references rather than assigned velocities; force integration determines the resulting speed.
- Added low-altitude Shift assistance: within 8 units of the support, descent levels toward the local terrain attitude and retains vertical damping so a controlled landing approach can satisfy the existing gates.
- Held the real glTF's highest animated skeleton root at its landed position while preserving articulated wing/leg tracks. The vehicle origin now solely owns takeoff/landing translation.
- Allowed grounded animation states to reach the normalized parking origin instead of applying the flying minimum-height clamp. Real-asset touchdown and power-down now meet at approximately the same origin, with the articulated body about 0.0065 units above the support in the flat-ground probe.
- Added regressions for faster force response, low-altitude attitude assistance, root-motion removal, grounded bounds, and the real asset's touchdown/power-down contact.
- **[tested]** Full `npm test`: **112 passed, 0 failed**. Syntax checks for changed JavaScript files and `git diff --check` passed. Real glTF parsing and transition probes passed on this machine.
- **[not tested]** Browser/WebGL visual, handling, and audio review remains pending because no browser is installed. No dependencies were added.

### Directional handling and landing controls follow-up — 2027-01-01

- Added small velocity-derived pitch/roll targets for horizontal travel, signed reverse-dive attitude, and level vertical-only Space/Shift flight. Low-altitude landing assistance remains unchanged.
- A/D now strafe left/right throughout dynamic flight, including combined with W/S. Q/E provide dedicated left/right yaw, including from a stationary hover. Automatic animation-stage control locking is unchanged.
- X now requests landing; E remains enter-on-foot on the ground and yaw-right in flight. Updated the HUD, README, and flight physics documentation.
- Added regressions for combined forward/strafe thrust, all-mode A/D strafe, Q/E hover yaw, reverse dives, and level vertical-only controls.
- **[tested]** Full `npm test`: **113 passed, 0 failed**. JavaScript syntax checks and `git diff --check` passed. Real glTF ground-contact and animation-boundary probes passed on this machine.
- **[not tested]** Browser/WebGL visual, handling, and audio review remains pending because no browser is installed. No dependencies were added.

### Velocity-derived ornithopter attitude — 2027-01-01

- Normal-flight pitch and roll targets now derive from the full 3D velocity in the current heading frame, with no direct W/S/A/D or dive-input tilt terms. Dive mode remains a force/lift modifier rather than a separate attitude command.
- Forward and vertical motion determine bounded pitch, reverse motion produces tail-first tilt, and lateral motion determines bank. Near-zero velocity targets level attitude; Q/E yaw remains independent. Vertical-only Space/Shift now pitches with the resulting climb or descent.
- Low-altitude support-plane alignment remains the explicit landing-approach exception. Updated the README, flight physics documentation, and velocity/control-independence regressions.
- **[tested]** Full `npm test`: **113 passed, 0 failed**. JavaScript syntax checks and `git diff --check` passed. Real glTF ground-contact and animation-boundary probes passed on this machine.
- **[not tested]** Browser/WebGL visual, handling, and audio review remains pending because no browser is installed. No dependencies were added.
