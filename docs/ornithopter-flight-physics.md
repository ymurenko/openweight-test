# Ornithopter flight physics investigation and implementation

**Date:** 2027-01-01

**Status:** Implemented on `agent/ornithopter-flight-physics`; browser handling review is still pending.

**Scope:** The powered ornithopter in `src/ornithopter.js`, its input in `src/main.js`, and the existing collision/state-machine integration. Camera zoom, audio attenuation, materials, animation clips, dust, and sandworm behavior are preserved rather than redesigned.

Sections 1–8 are the pre-change investigation and design record. Section 9 describes the implemented result and its verification.

## 1. Sources reviewed

The following source was checked on 2027-01-01:

- `src/ornithopter.js`: constants at lines 40–55; input mapping at 747–757; velocity and attitude state at 837–860; flight updates at 1448–1561; stage transitions at 1636–1760; collision response at 1264–1375.
- `src/main.js`: the frame delta is capped at 0.05 seconds at line 811; keyboard controls and the update call are at 575–603 and 713–734.
- `test/ornithopter.test.js`: flight, dive, reversal, strafing, landing, and collision regressions.
- `src/physics.js`: Cannon-es is currently used for pooled debris, not for the ornithopter.

Before the implementation, the existing full test suite was run on this machine: **98 passed, 0 failed** **[tested]**. A small synthetic, flat-ground controller probe was also run at 60 Hz; its results are recorded in section 7. This is not a browser handling review **[not tested]**.

## 2. What the current controller does

`updateFlight` is a **target-velocity servo**, not a force-based rigid-body simulation:

1. Digital keys produce forward, turn, strafe, and vertical inputs.
2. A target velocity is constructed from the horizontal heading, a pitch-dependent airspeed multiplier, and fixed climb/descent speeds.
3. `velocity.lerp(targetVelocity, response)` approaches that target exponentially. The response rates are 3, 4.5, or half those values during a dive.
4. Position is integrated with `position += velocity * dt`.
5. Pitch and roll are separately eased toward values derived mostly from vertical velocity and input. They affect a later airspeed heuristic, but do not generate aerodynamic forces.
6. Dive release uses a separate five-second `setLength` ramp. Opposing horizontal input has a special exponential braking branch.

The important constants are 36 units/s for normal flight, 72 units/s for the dive cap, 12 units/s climb, 10 units/s descent, and 1.25 rad/s yaw **[checked]**. There is no aircraft mass, gravitational acceleration, lift, aerodynamic drag, angular velocity, or moment of inertia in this controller.

This design is responsive and easy to tune, but it does not model the physical quantity that the controls are supposed to represent.

## 3. Findings

### 3.1 Momentum is removed by the control law, not by a physical force

With no horizontal or vertical input, the target velocity is zero. The ordinary lerp therefore brakes the aircraft toward a stationary hover even when the pilot is not applying a brake. In the synthetic probe, an initial forward speed of 36 units/s fell to **1.792 units/s after one second with no input** **[tested]**.

The reverse-input branch is a useful improvement: it brakes the old horizontal motion before reverse thrust crosses zero. However, it is a special case rather than a general momentum model. Ordinary turns, strafing, and neutral input still redirect or erase velocity through the same target-velocity lerp.

Momentum is conserved only when the net external force is zero. Thrust, drag, gravity, and collisions are external forces here; the problem is that the current code changes momentum by directly assigning a desired velocity, without an explicit force or energy account.

### 3.2 Climb and dive do not have a consistent energy exchange

There is no gravitational potential energy term and no engine-work term. Climbing commands a vertical target velocity while a pitch heuristic reduces horizontal target speed. Diving commands a larger horizontal target and then caps total speed. These are useful gameplay rules, but they do not guarantee a physically consistent trade between kinetic energy and potential energy.

In the synthetic probe **[tested]**:

- Level forward flight after 10 seconds reached 34.704 units/s, with a pitch of 0.04 rad.
- Forward flight with Space after 5 seconds had horizontal speed 27.576 units/s, vertical speed 12 units/s, and total speed 30.074 units/s.

Thus the climbing example gained altitude while its total speed and kinetic energy were lower than in the level example; the controller does not explain that difference through thrust work, drag, or gravitational potential energy. A powered aircraft may add energy through its engine, but the current model has no way to account for that work.

The dive recovery has a related edge case. A synthetic dive released with **no input** retained approximately 63 units/s after one second and was forced to the scripted 35 units/s at five seconds **[tested]**. The recovery ramp preserves the current direction while assigning its magnitude, so it can continue a trajectory without pilot thrust and then abruptly return to the ordinary zero-target braking behavior.

### 3.3 Attitude is mostly a visual/output signal

Pitch and roll do not produce lift, side force, or moments. The forward vector used for thrust is horizontal and ignores pitch. Yaw changes at a constant rate whenever W or S is held, including when the aircraft has little or no airspeed. A synthetic W+A probe from rest produced **1.25 rad of yaw after one second** **[tested]**.

This can feel arcade-like, but a realistic aircraft needs a relationship among bank, lift, turn rate, airspeed, and angular inertia. At low speed, directional thrust may be needed for maneuvering; at speed, banked lift should curve the velocity vector rather than merely rotating the nose.

### 3.4 Transitions and contacts introduce discontinuities

- `requestLanding()` sets the complete velocity to zero before entering touchdown **[checked]**. The synthetic probe successfully requested landing at 36 units/s and observed an immediate transition to zero velocity **[tested]**. Altitude and terrain safety are checked, but speed, descent rate, and attitude are not.
- Liftoff is kinematic. At the handoff to flying, the code assigns an initial vertical velocity of 1.5 units/s **[checked]**, although the smoothstep liftoff trajectory has zero derivative at its endpoint. This is a small but real velocity discontinuity.
- Collision response zeroes the world axis with the largest movement delta, rather than removing only the velocity component along a contact normal. Terrain and obstacle support also leave horizontal velocity untouched **[checked]**. This can make impacts feel like axis-aligned stops rather than physical contacts.
- The play-area clamp changes position without changing horizontal velocity. The probe left the aircraft at the clamp with forward velocity still at 36 units/s **[tested]**. The altitude clamps similarly alter position/vertical velocity abruptly.

### 3.5 Large frame steps can outrun the collision solver

The main loop caps `dt` at 0.05 seconds. At the 72-unit/s dive cap, that is up to 3.6 units of travel per update. Exponential response factors are frame-rate independent, but position integration and the current overlap/rollback collision solver are not a full continuous collision system. A sufficiently thin obstacle can be crossed between samples without a current overlap **[verify]**. This risk should be tested rather than assumed away.

## 4. Proposed model

### 4.1 Keep the game architecture; change the force law

Do not replace the existing animation state machine or collision geometry wholesale. Add a small flight-dynamics layer inside the flying state and retain the current stage transitions, camera, audio, and visual animation hooks.

Use a mass `m`, velocity `v`, orientation quaternion `q`, and angular velocity `ω`. The translational equation should be:

```text
m * dv/dt = F_thrust + F_lift + F_gravity + F_drag + F_contact
```

with:

```text
F_gravity = (0, -m * g, 0)
F_drag    = -0.5 * rho * Cd * S * |v_air| * v_air
```

A quadratic drag term gives a natural terminal speed in a dive. A small linear damping term can be retained for numerical stability and low-speed handling, but it should be identified as damping rather than hidden inside a target-velocity lerp.

The ornithopter needs a low-speed flapping-lift or vectored-thrust term so it can hover. Aerodynamic lift can grow with dynamic pressure and angle of attack; at low airspeed, engine-driven wing thrust must supply the vertical force. This is a simplified lifting-aircraft model, not a claim to simulate individual wing flaps.

For attitude, use angular acceleration and damping:

```text
I * dω/dt = τ_control - c * ω
```

A critically damped fly-by-wire controller can generate `τ_control` from desired pitch, roll, and yaw rates. This keeps the aircraft stable while making attitude a cause of motion rather than merely a visual readout. Normalize the quaternion after integration.

All numerical constants above are design placeholders, not measured aircraft data **[verify]**. In particular, use 9.81 units/s² only if one world unit represents one meter; otherwise choose a game-scaled gravity and tune it against the existing world scale.

### 4.2 Use an explicit energy budget for tuning and tests

For a simplified model, track:

```text
K = 0.5 * m * |v|^2
U = m * g * height
```

The useful invariant is not “total energy is always constant.” It is:

```text
d(K + U)/dt = P_actuators - P_drag - P_collision
```

where `P_actuators` is mechanical work supplied by the engine/vectored thrust and `P_drag` is dissipation. Ideal lift perpendicular to the relative airflow does no work; engine-driven flapping lift is included in actuator work.

This gives climb and dive meaningful behavior:

- At fixed engine power, climbing should reduce airspeed as potential energy increases.
- Diving should convert potential energy into kinetic energy, with drag establishing a terminal speed instead of an arbitrary `setLength` cap.
- Neutral input should not teleport speed to zero. With engine thrust reduced, drag slows horizontal motion and gravity affects vertical motion unless the low-speed lift/hover system is actively maintaining altitude.

The existing 36-unit/s cruise and 72-unit/s dive can remain **gameplay tuning targets**, but they should emerge from thrust, lift, gravity, and drag rather than be assigned directly **[verify]**.

### 4.3 Preserve recognizable controls with assisted handling

A realistic model can still be approachable:

- **W/S:** forward and reverse thrust, not a target speed.
- **A/D with W/S:** bank/turn; turn authority should increase with airspeed and produce a curved trajectory. At very low speed, use limited directional thrust or a clearly assisted turn mode.
- **A/D without W/S:** retain strafing as an assisted directional-thrust mode, with lateral drag and momentum rather than an instant velocity target.
- **Space/Shift:** command collective/lift or pitch, with an optional altitude-hold assist. Do not directly assign vertical velocity.
- **Dive:** Shift reduces lift or commands a nose-down attitude; gravity and drag produce the dive. On release, return attitude gradually and let engine thrust and drag recover speed.
- **Opposing input:** retain the required momentum-braking behavior as a controlled reverse-thrust/aerodynamic-brake force. It should brake the existing velocity continuously, cross zero smoothly, and only then establish reverse motion. Generalize the idea to lateral and vertical motion where appropriate.

If the five-second dive recovery is retained for gameplay consistency, implement it as a bounded engine/braking force or power schedule, never as a direct velocity magnitude assignment. It should not force a no-input aircraft to keep moving at a prescribed speed.

### 4.4 Make transitions and contacts continuous

- Gate landing on low horizontal speed, low descent rate, and acceptable attitude, or provide a flare/landing-approach state. Do not zero velocity merely because the player pressed E. Start the touchdown animation after the dynamic aircraft has reached a safe contact/flare state.
- Match the velocity at the liftoff-to-flying handoff, or keep the handoff in the dynamic integrator so there is no artificial 1.5-unit/s impulse.
- On contact, remove the inward normal component and apply friction to the tangential component. A near-zero restitution is appropriate for sand and a heavy aircraft. Preserve tangential momentum instead of zeroing a whole world axis.
- At world boundaries, remove the outward normal velocity or apply a soft boundary force. Do not leave a nonzero velocity pressing into a clamp.
- Use fixed-size substeps or speed-based substepping, plus swept/continuous collision checks for thin geometry. A starting point of 1/120 second can be evaluated, but the required step should be based on tested travel per step, not chosen arbitrarily **[verify]**.

## 5. Suggested implementation order

1. **Characterize first:** add deterministic tests for the current edge cases and document the intended control feel.
2. **Translational dynamics:** introduce mass, gravity, drag, and actuator forces while retaining the existing state machine and collision shapes.
3. **Attitude and turning:** add damped angular dynamics and bank/lift coupling; retain assisted low-speed controls.
4. **Energy-based dive/recovery:** remove direct velocity magnitude assignment and tune cruise/dive targets through forces.
5. **Transitions and contacts:** add landing gates/flare, continuous handoff, normal-based response, boundary response, and substepping.
6. **Browser tuning:** evaluate handling, camera motion, animation response, and audio together before changing visual or audio systems.

This order keeps the first change reviewable and avoids disturbing unrelated gameplay.

## 6. Validation plan

The eventual implementation should include tests for:

- **Momentum:** no input does not directly assign zero velocity; opposing thrust reduces signed velocity smoothly before reverse motion.
- **Energy:** with actuators, drag, and contacts disabled, `K + U` remains constant within integration tolerance; with drag it decreases; with actuator work it matches the energy balance.
- **Climb/dive:** fixed-power climbing loses airspeed, and diving gains speed with a drag-limited terminal value rather than a scripted magnitude reset.
- **Attitude:** turning requires appropriate airspeed/authority and produces lateral acceleration; pitch and roll affect forces.
- **Continuity:** takeoff and landing have no unexplained velocity jumps; high-speed landing requests are rejected or flared.
- **Contacts and bounds:** only inward normal velocity is removed, tangential motion is retained subject to friction, and outward boundary velocity is cleared.
- **Frame rate:** equivalent 30, 60, and 144 Hz runs produce nearly the same trajectory and remain stable at maximum dive speed.
- **Regression:** existing animation stages, camera zoom, distance audio, dust emission, collision shapes, and sandworm behavior remain covered.

Browser visual and audio review remains necessary after any implementation; this document does not claim such review has occurred.

## 7. Pre-change synthetic probe notes

The probe used the real pre-change `OrnithopterVehicle.updateFlight` method with a synthetic model, flat ground, 60 Hz updates, and a large play area. It was intended to expose control-law behavior, not to validate the real asset or browser feel. These are historical measurements, not results from the new force model.

| Scenario | Observed result |
| --- | --- |
| 36 units/s forward, then no input for 1 s | Speed 1.792 units/s |
| W for 10 s | Speed 34.704 units/s; pitch 0.04 rad |
| W+Space for 5 s | Horizontal 27.576, vertical 12, total 30.074 units/s |
| Dive release with no input | About 63 units/s after 1 s; scripted 35 units/s at 5 s |
| W+A from rest for 1 s | Yaw 1.25 rad |
| Landing request at 36 units/s | Accepted; velocity immediately became zero |
| Position at play-area boundary | Position clamped; forward velocity remained 36 units/s |

All probe results in this section are **[tested]** on this machine. They are evidence about the current controller, not measurements of a real ornithopter.

## 8. Recommendation

Proceed with a **force-based, fly-by-wire-assisted model**, rather than simply adding more velocity caps or response-rate constants. The highest-value changes are explicit gravity/drag/actuator forces, attitude-driven turning, energy-based climb/dive behavior, and continuous landing/collision transitions. Keep the existing game state machine and use the current 36/72-unit/s values only as tuning targets until the new model has been tested in the browser.

## 9. Implemented result

The pre-change servo was replaced by `src/flight-dynamics.js`. It integrates translational and angular state with semi-implicit Euler steps, gravity, collective/dynamic-pressure lift, quadratic and linear drag, bounded thrust/braking, and damped attitude moments. The state uses a YXZ quaternion convention consistently with the vehicle's rendered Euler rotation. The 36-unit/s cruise and 72-unit/s dive figures remain tuning references; neither is assigned as a velocity.

`src/ornithopter.js` retains the animation stages, camera, audio, dust, and collision geometry. Flight updates use bounded time/travel substeps. Contacts remove inward normal velocity and apply bounded tangential friction, world bounds remove only outward velocity, and landing requests require a slow, level, clear approach. An accepted landing retains momentum through a bounded flare; liftoff hands off without the former artificial vertical impulse. Shift-release recovery is a timed bounded braking window, and opposing input cancels that recovery before braking through zero.

The handling follow-up doubles forward/reverse thrust (10 units/s²), dive thrust (14 units/s²), strafe thrust (6 units/s²), and climb assistance (16 units/s²). These are force constants, not velocity assignments; the 36-unit/s reference remains in the lift and turn-authority tuning. Within 8 units of the support, holding Shift supplies a landing-attitude target aligned with the local support plane and retains vertical damping. This lets a pilot level a nose-down dive and settle within the existing speed and attitude gates without disabling the normal high-altitude dive.

A subsequent handling pass makes A/D directional left/right strafe throughout dynamic flight, including when combined with W/S. Q/E provide dedicated left/right yaw throughout dynamic flight, including a stationary hover; W/S no longer turn the aircraft with A/D. X requests landing, while E remains available for yaw-right in flight and enter-on-foot on the ground. Normal-flight pitch and roll targets now use the full 3D velocity in the current heading frame, independently of W/S/A/D and dive input: pitch follows vertical versus horizontal travel (with reverse motion producing tail-first tilt), and roll follows lateral travel. Tilt is bounded by `FLIGHT_MAX_PITCH` and `FLIGHT_MAX_BANK`; near-zero velocity targets level attitude. Vertical-only Space/Shift therefore produces pitch with the resulting climb/descent rather than retaining a level pose. The low-altitude landing-attitude assist is the explicit exception and still takes priority. Automatic starting, liftoff, touchdown, and power-down animation stages retain their existing control locking.

The real glTF's highest animated skeleton root is now held at its landed position while all articulated tracks and their timing are preserved. The vehicle origin is the single source of takeoff/landing translation, so root motion cannot drift the rendered aircraft away from its collider. Grounded animation states also bypass the ordinary minimum-flight-height clamp: the normalized parking origin can be below that clamp, and touchdown now reaches it continuously instead of snapping during power-down.

Validation on this machine:

- Pure dynamics tests cover ballistic energy conservation, drag dissipation, momentum reversal, climb/dive behavior, combined forward/strafe thrust, Q/E yaw in hover and coordinated flight, direction-derived attitude, and 30/60/144 Hz integration.
- Vehicle regressions cover the orientation convention, substep consistency, landing gates and momentum retention, low-altitude Shift assistance, swept/oblique contacts, boundaries, takeoff handoff, and the existing animation/audio/camera systems.
- The real glTF regression checks that the skeleton-root track is constant, retains all 59 channels, and keeps the articulated fuselage in contact through the touchdown/power-down boundary. A separate real-asset probe measured the parking origin at approximately **-0.49565** on both sides of that boundary and a visual body minimum of approximately **0.0065 units** above the support **[tested]**.
- The final full-suite result and syntax/diff checks are recorded in `progress_log.md`.

**[not tested]** Browser/WebGL handling, visual, and audio review remains required when a browser is available. Synthetic probes do not establish real-asset or browser feel.
