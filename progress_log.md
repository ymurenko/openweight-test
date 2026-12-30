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

**Status: Revision implemented — awaiting M2 browser test**

- Cluster rocks and outcrops instead of scattering them uniformly.
- Use three angular rock types: boulders, flattened slabs, and tapered shards, plus buried rocks, arroyos, and natural rock landmarks.
- Remove dry vegetation and layered stratified formations after browser feedback.
- Add terrain and rock collision, with a grounded jump replacing dodge so the player can land on rocks.
- Keep repeated geometry instanced and deterministic.

### M3 — Dune-inspired environmental storytelling

**Status: Blocked — waiting for M2 browser test**

- Add original Fremen stillsuit/water-container details and a sparse camp.
- Add a ruined harvester or worm-rider marker as a landmark.
- Consider distant worm migration and a rare spice-blow event.
- Use original procedural interpretations rather than copied film assets.

### M4 — Ground-level sand movement and impact detailing

**Status: Blocked — waiting for M3**

- Add near-surface saltating sand sheets, ripple migration, dust veils, and tracks.
- Keep particle and debris pools bounded.

### M5 — Visual verification and polish

**Status: Blocked — waiting for M4**

- Review the complete experience in a browser when one is available.
- Tune composition, scale, materials, and performance based on observed results.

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

- No external textures, HDRIs, or models were required for M1 or M2.
- Any external asset added later requires a separate license and safety review.
