import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  FLIGHT_CRUISE_SPEED,
  FLIGHT_GRAVITY,
  FLIGHT_MASS,
  flightOrientation,
  integrateFlightDynamics,
} from '../src/flight-dynamics.js';

function makeState(velocity = [0, 0, 0]) {
  return {
    position: new THREE.Vector3(0, 100, 0),
    velocity: new THREE.Vector3(...velocity),
    orientation: flightOrientation(0, 0, 0),
    angularVelocity: new THREE.Vector3(),
  };
}

function run(state, controls, seconds, dt = 1 / 120, options = {}) {
  const steps = Math.round(seconds / dt);
  for (let step = 0; step < steps; step += 1) {
    integrateFlightDynamics(state, controls, dt, options);
  }
  return state;
}

function euler(state) {
  return new THREE.Euler().setFromQuaternion(state.orientation, 'YXZ');
}

test('ballistic flight conserves mechanical energy within integration tolerance', () => {
  const state = makeState([3, 4, -2]);
  const energy = () => 0.5 * FLIGHT_MASS * state.velocity.lengthSq()
    + FLIGHT_MASS * FLIGHT_GRAVITY * state.position.y;
  const initial = energy();
  run(state, {}, 1, 1 / 10000, {
    actuators: false, lift: false, drag: false, attitude: false,
  });
  assert.ok(Math.abs(energy() - initial) < 0.01,
    'gravity exchanges kinetic and potential energy without a hidden servo');
});

test('drag dissipates mechanical energy', () => {
  const state = makeState([20, 0, 0]);
  const initial = 0.5 * FLIGHT_MASS * state.velocity.lengthSq();
  run(state, {}, 1, 1 / 120, {
    gravity: 0, actuators: false, lift: false, attitude: false,
  });
  assert.ok(state.velocity.length() < 20);
  assert.ok(0.5 * FLIGHT_MASS * state.velocity.lengthSq() < initial);
});

test('neutral input preserves momentum and only drag slows it', () => {
  const state = makeState([FLIGHT_CRUISE_SPEED, 0, 0]);
  run(state, {}, 1);
  assert.ok(state.velocity.x > 20 && state.velocity.x < FLIGHT_CRUISE_SPEED,
    'neutral input does not assign zero or a target speed');
  assert.ok(Math.abs(state.velocity.y) < 1e-6, 'level hover assistance balances gravity');
});

test('opposing thrust brakes through zero before reverse motion', () => {
  const state = makeState([12, 0, 0]);
  integrateFlightDynamics(state, { back: true }, 1 / 120);
  assert.ok(state.velocity.x > 0 && state.velocity.x < 12,
    'the first step reduces forward momentum without teleporting');
  run(state, { back: true }, 1, 1 / 120);
  assert.ok(state.velocity.x < 0, 'reverse thrust establishes motion after the crossing');
  assert.ok(state.velocity.x > -5, 'reverse acceleration remains bounded');
});

test('faster thrust and climb remain force-driven with a drag-limited dive', () => {
  const level = run(makeState(), { forward: true }, 20);
  const climb = run(makeState(), { forward: true, up: true }, 20);
  const dive = run(makeState(), { forward: true, down: true }, 20);
  const levelSpeed = level.velocity.length();
  assert.ok(levelSpeed > 40 && levelSpeed < 60,
    'the increased thrust raises the equilibrium speed without assigning 36 units/s');
  assert.ok(climb.velocity.x < level.velocity.x,
    'climbing diverts forward airspeed into potential energy');
  assert.ok(climb.velocity.y > 5, 'the doubled climb assistance responds quickly');
  assert.ok(dive.velocity.y < -40, 'gravity produces a sustained descent');
  assert.ok(dive.velocity.length() > levelSpeed * 1.5,
    'the dive gains speed rather than assigning a fixed magnitude');
  assert.ok(dive.velocity.length() < 100, 'quadratic drag limits the dive speed');
});

test('faster WASD and climb forces are applied on the first step', () => {
  const forward = makeState();
  integrateFlightDynamics(forward, { forward: true }, 1 / 120, {
    gravity: 0, drag: false, attitude: false,
  });
  assert.ok(Math.abs(forward.velocity.x - 10 / 120) < 1e-8);

  const strafe = makeState();
  integrateFlightDynamics(strafe, { left: true }, 1 / 120, {
    gravity: 0, drag: false, attitude: false,
  });
  assert.ok(Math.abs(strafe.velocity.z + 6 / 120) < 1e-8);

  const combined = makeState();
  integrateFlightDynamics(combined, { forward: true, left: true }, 1 / 120, {
    gravity: 0, drag: false, attitude: false,
  });
  assert.ok(Math.abs(combined.velocity.x - 10 / 120) < 1e-8,
    'W and A can apply forward and left thrust together');
  assert.ok(Math.abs(combined.velocity.z + 6 / 120) < 1e-8);

  const climb = makeState();
  integrateFlightDynamics(climb, { up: true }, 1 / 120, {
    drag: false, attitude: false,
  });
  assert.ok(Math.abs(climb.velocity.y - 16 / 120) < 1e-8);
});

test('attitude follows the full velocity direction without key-based tilt', () => {
  const stillAir = { gravity: 0, actuators: false, lift: false, drag: false };
  const forward = run(makeState([FLIGHT_CRUISE_SPEED, 0, 0]), {}, 1, 1 / 120, stillAir);
  const reverse = run(makeState([-FLIGHT_CRUISE_SPEED, 0, 0]), {}, 1, 1 / 120, stillAir);
  const left = run(makeState([0, 0, -FLIGHT_CRUISE_SPEED]), {}, 1, 1 / 120, stillAir);
  const right = run(makeState([0, 0, FLIGHT_CRUISE_SPEED]), {}, 1, 1 / 120, stillAir);
  assert.ok(Math.abs(euler(forward).z) < 1e-6, 'level forward travel stays level');
  assert.ok(Math.abs(euler(reverse).z) < 1e-6, 'level reverse travel stays tail-first and level');
  assert.ok(euler(left).x < -0.02, 'leftward velocity rolls left');
  assert.ok(euler(right).x > 0.02, 'rightward velocity rolls right');

  const forwardDive = run(makeState([FLIGHT_CRUISE_SPEED, -20, 0]),
    {}, 1, 1 / 120, stillAir);
  const reverseDive = run(makeState([-FLIGHT_CRUISE_SPEED, -20, 0]),
    {}, 1, 1 / 120, stillAir);
  assert.ok(euler(forwardDive).z < euler(forward).z,
    'forward descent produces nose-down pitch');
  assert.ok(euler(reverseDive).z > euler(reverse).z,
    'reverse descent produces tail-first pitch');

  const neutral = makeState([FLIGHT_CRUISE_SPEED, -20, 0]);
  const commanded = makeState([FLIGHT_CRUISE_SPEED, -20, 0]);
  integrateFlightDynamics(neutral, {}, 1 / 120, stillAir);
  integrateFlightDynamics(commanded, { forward: true, down: true }, 1 / 120, stillAir);
  assert.ok(neutral.orientation.angleTo(commanded.orientation) < 1e-8,
    'the same velocity produces the same attitude with or without dive/key input');

  const climb = run(makeState(), { up: true }, 1);
  const descent = run(makeState(), { down: true }, 1);
  assert.ok(climb.velocity.y > 0 && descent.velocity.y < 0,
    'vertical-only controls still climb and descend');
  assert.ok(euler(climb).z > 0.02, 'vertical-only climb produces nose-up pitch');
  assert.ok(euler(descent).z < -0.02, 'vertical-only descent produces nose-down pitch');
  for (const state of [climb, descent]) {
    assert.ok(Math.abs(euler(state).x) < 1e-6, 'vertical-only motion keeps roll level');
  }
});

test('Q/E yaw in a hover and bank coordinated flight', () => {
  const hoverLeft = run(makeState(), { yawLeft: true }, 1);
  const hoverRight = run(makeState(), { yawRight: true }, 1);
  assert.ok(euler(hoverLeft).y > 0, 'Q yaws left even without forward speed');
  assert.ok(euler(hoverRight).y < 0, 'E yaws right even without forward speed');

  const coordinated = run(makeState([FLIGHT_CRUISE_SPEED, 0, 0]),
    { forward: true, yawLeft: true }, 1);
  assert.ok(euler(coordinated).y > 0, 'Q remains a yaw control with W held');
  assert.ok(coordinated.velocity.z < -1 && coordinated.position.z < 0,
    'banked lift produces lateral acceleration and a curved path');
  assert.ok(Math.abs(euler(coordinated).x) > 0.1, 'the aircraft banks into the yaw');
});

test('30, 60, and 144 Hz integration remain close over a maneuver', () => {
  const states = [30, 60, 144].map((hz) => run(
    makeState([FLIGHT_CRUISE_SPEED, 0, 0]),
    { forward: true, yawLeft: true, up: true },
    5,
    1 / hz,
  ));
  for (const state of states.slice(1)) {
    assert.ok(state.position.distanceTo(states[0].position) < 2,
      'frame-rate changes do not materially change the trajectory');
    assert.ok(state.velocity.distanceTo(states[0].velocity) < 0.5,
      'frame-rate changes do not materially change the velocity');
  }
});
