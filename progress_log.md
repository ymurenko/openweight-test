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

### M2 — Composed environment and ecosystem detail

**Status: Implemented — awaiting M2 browser test**

- Cluster rocks and outcrops instead of scattering them uniformly.
- Add stratified formations, buried rocks, arroyos, dry branching vegetation, and navigational landmarks.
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

### M2 — 2026-12-29

- Added deterministic rock clusters, partially buried rocks, six-layer stratified formations, three navigational spire landmarks, and dry branching vegetation.
- Added two shallow winding arroyos to the shared terrain height function so the mesh, player, and scenery stay aligned.
- Repeated environment geometry uses instanced meshes; no external assets or dependencies were added.
- **[tested]** `npm test`: 16 passed, 0 failed.
- **[tested]** Syntax checks for `src/main.js`, `src/terrain.js`, `src/environment.js`, `src/worm.js`, and `server.js` passed; `git diff --check` passed.
- **[tested]** The game, environment module, and terrain module returned HTTP 200 from the local server.
- **[not tested]** Browser/WebGL visual review of M2; no browser is installed in this environment.

M2 is implemented and awaiting browser review. M3 has not been started.

- No external textures, HDRIs, or models were required for M1 or M2.
- Any external asset added later requires a separate license and safety review.
