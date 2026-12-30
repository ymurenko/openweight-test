# Progress Log

## Goal

Improve the desert game's visual fidelity and realism through geometry, environment design, and sandworm anatomy while preserving the existing Three.js gameplay and post-processing pipeline.

## Milestones

### M1 — Wind-shaped terrain and organic sandworm foundation

**Status: Completed — refinement awaiting browser test**

- Replace the mostly isotropic dune height field with wind-aligned, asymmetric dunes and finer near-field terrain detail.
- Add slope-aware sand coloring and improve the distant terrain's dune language.
- Replace the stacked cylinder worm body with a continuous tapered mesh, procedural surface detail, articulated posing, and a more organic mouth/head.
- After the first browser test, add three concentric tooth layers (70 teeth total), hinged jaw plates that close after the pop-up, and halve the previous pop-up height.
- Preserve the warning ring, attack timing, hit detection, debris hooks, and scene cleanup behavior.

**Completion criteria**

- [x] Deterministic terrain and geometry tests pass.
- [x] Syntax and diff checks pass.
- [x] Warning ring, attack timing, hit detection, debris hooks, and cleanup are preserved.
- [ ] Browser visual review of the M1 refinement — requested before M2 begins.

### M2 — Composed environment and ecosystem detail

**Status: Blocked — waiting for M1 refinement browser test**

- Cluster rocks and outcrops instead of scattering them uniformly.
- Add stratified formations, buried rocks, arroyos, dry branching vegetation, and navigational landmarks.
- Keep repeated geometry instanced and deterministic.

### M3 — Dune-inspired environmental storytelling

**Status: Blocked — waiting for M2**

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

### M1 refinement — 2026-12-29

- First browser test: the user reported that M1 looked good and requested the mouth and pop-up refinements.
- **[tested]** Three tooth layers contain 70 teeth; jaw angles change from open to closed after the rise.
- **[tested]** Pop-up height is 31% of `FULL_POP_UP_HEIGHT`, half the previous 62% setting.
- **[tested]** `npm test`: 14 passed, 0 failed; syntax checks and `git diff --check` passed.
- **[not tested]** Browser/WebGL visual review of the refinement; no browser is installed in this environment.

M1 refinement is implemented. M2 remains blocked until the browser test is completed.

- No external textures, HDRIs, or models were required for M1.
- Any external asset added later requires a separate license and safety review.
