import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { updatePlayerMotion } from '../src/game-logic.js';
import { makeHarvesterHull } from '../src/harvester.js';
import {
  OrnithopterAudio,
  ornithopterDistanceGain,
  ORNITHOPTER_AUDIO_REFERENCE_DISTANCE,
} from '../src/ornithopter-audio.js';
import {
  adjustOrnithopterCameraDistance,
  FLIGHT_SPEED,
  flightControlsFromKeys,
  normalizeOrnithopterModel,
  OrnithopterVehicle,
  ORNITHOPTER_LENGTH,
  ORNITHOPTER_DUST_HEIGHT,
  ORNITHOPTER_CAMERA_DISTANCE,
  ORNITHOPTER_CAMERA_MIN_DISTANCE,
  ORNITHOPTER_CAMERA_MAX_DISTANCE,
  ORNITHOPTER_EMISSIVE_BOOST,
  START_DURATION,
  LIFTOFF_DURATION,
  MAX_LANDING_TILT,
} from '../src/ornithopter.js';

function createSourceModel() {
  const source = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4, 2, 2),
    new THREE.MeshStandardMaterial({
      name: 'MAIN.001', transparent: true, metalness: 0.83, roughness: 0.51,
      map: new THREE.Texture(),
    }),
  );
  source.add(body);
  // This large wing makes it possible to prove that it is excluded from the
  // fuselage collision hull.
  source.add(new THREE.Mesh(
    new THREE.BoxGeometry(4, 1, 20),
    new THREE.MeshStandardMaterial({ name: 'BLADES', metalness: 0.88, roughness: 0.48 }),
  ));
  const rotor = new THREE.Object3D();
  rotor.name = 'Rotor';
  source.add(rotor);
  const duration = 33.79166793823242;
  const times = [0, 11, 16, 18, 28, duration];
  const values = [];
  for (const angle of [0, 0, Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2]) {
    const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    values.push(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  }
  const clip = new THREE.AnimationClip('source-flight', duration, [
    new THREE.QuaternionKeyframeTrack('Rotor.quaternion', times, values),
  ]);
  return { source, clip };
}

function createAsset() {
  const { source, clip } = createSourceModel();
  return normalizeOrnithopterModel(source, [clip]);
}

function createVehicle(asset, options = {}) {
  return new OrnithopterVehicle(asset, {
    site: { x: 0, z: 0, yaw: 0 },
    heightAt: () => 0,
    playArea: 100,
    ...options,
  });
}

class FakeAudioSource {
  constructor() {
    this.playbackRate = { value: 1 };
    this.loop = false;
    this.stopped = false;
  }

  connect() {}
  start() { this.started = true; }
  stop() { this.stopped = true; }
  disconnect() {}
}

class FakeAudioContext {
  constructor() {
    this.currentTime = 0;
    this.state = 'running';
    this.destination = {};
    this.sources = [];
    this.gainNodes = [];
  }

  createBufferSource() {
    const source = new FakeAudioSource();
    this.sources.push(source);
    return source;
  }

  createGain() {
    const gainNode = { gain: { value: 1 }, connect() {}, disconnect() {} };
    this.gainNodes.push(gainNode);
    return gainNode;
  }

  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
}

function createTestAudio(durations = { start: 1, flight: 6, landing: 12 }) {
  const context = new FakeAudioContext();
  const buffers = Object.fromEntries(Object.entries(durations).map(
    ([name, duration]) => [name, { duration }],
  ));
  return { audio: new OrnithopterAudio(context, buffers), context };
}

function advanceAudioFrames(vehicle, context, seconds, controls = {}) {
  const frames = Math.ceil(seconds * 60);
  let event = null;
  for (let frame = 0; frame < frames; frame += 1) {
    context.currentTime += 1 / 60;
    event = vehicle.update(1 / 60, controls);
  }
  return event;
}

function advance(vehicle, seconds, controls = {}) {
  const frames = Math.ceil(seconds * 60);
  for (let frame = 0; frame < frames; frame += 1) vehicle.update(1 / 60, controls);
}

function visualBodyMinY(root) {
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (object.isSkinnedMesh) object.skeleton.update();
  });
  const point = new THREE.Vector3();
  let minimum = Infinity;
  root.traverse((object) => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some((material) => material?.name === 'BLADES')) return;
    const positions = object.geometry?.attributes?.position;
    if (!positions) return;
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index);
      if (object.isSkinnedMesh) object.applyBoneTransform(index, point);
      point.applyMatrix4(object.matrixWorld);
      minimum = Math.min(minimum, point.y);
    }
  });
  return minimum;
}

function disposeObject(root) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
    else if (object.material) materials.add(object.material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

test('ornithopter normalization creates five stages and a fuselage-only hull', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    asset.model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(asset.model);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(size.x - ORNITHOPTER_LENGTH) < 1e-5);
    assert.ok(Math.abs(center.x) < 1e-5);
    assert.ok(Math.abs(center.z) < 1e-5);
    assert.ok(Math.abs(bounds.min.y) < 1e-5);
    assert.deepEqual(Object.keys(asset.animations), [
      'start', 'liftoff', 'flying', 'touchdown', 'powerdown',
    ]);
    assert.ok(Math.abs(asset.animations.start.duration - 11) < 0.001);
    assert.ok(Math.abs(asset.animations.liftoff.duration - 5) < 0.001);
    assert.ok(Math.abs(asset.animations.flying.duration - 6) < 0.001,
      'three two-second passes match the six-second flight audio loop');
    assert.ok(Math.abs(asset.animations.touchdown.duration - 10) < 0.001);
    assert.ok(asset.animations.powerdown.duration > 5.7);
    assert.ok(asset.cameraPivots.landed.isVector3);
    assert.ok(asset.cameraPivots.flying.isVector3);
    assert.equal(asset.animations.flying.tracks.length, 1);
    const flightTrack = asset.animations.flying.tracks[0];
    const flightInterpolant = flightTrack.createInterpolant();
    const firstPass = Array.from(flightInterpolant.evaluate(1));
    for (const time of [3, 5]) {
      const laterPass = Array.from(flightInterpolant.evaluate(time));
      assert.ok(firstPass.every((value, index) => Math.abs(value - laterPass[index]) < 0.0001),
        'each audio loop contains three matching animation passes');
    }
    assert.ok(asset.fuselageHull.triangles.length > 0);
    assert.ok(asset.fuselageHull.solidPolygon.length >= 3);
    const fullWidth = asset.localBounds.max.z - asset.localBounds.min.z;
    const hullWidth = asset.fuselageHull.bounds.max.z - asset.fuselageHull.bounds.min.z;
    assert.ok(hullWidth < fullWidth / 2, 'the moving wing must not define collision width');
    assert.ok(vehicle.collider.maxZ - vehicle.collider.minZ < fullWidth / 2);
    assert.ok(vehicle.collider.triangles.length > 0);
    const fuselageMaterial = vehicle.model.getObjectByProperty('isMesh', true).material;
    assert.equal(fuselageMaterial.name, 'MAIN.001');
    assert.equal(fuselageMaterial.transparent, false, 'fuselage must render in the opaque pass');
    assert.equal(fuselageMaterial.depthWrite, true);
    assert.equal(fuselageMaterial.depthTest, true);
    assert.equal(fuselageMaterial.alphaTest, 0.5, 'texture cutouts remain supported');
    assert.ok(fuselageMaterial.map, 'the fixture has a base-color texture to modulate the lift');
    assert.equal(fuselageMaterial.emissiveMap, fuselageMaterial.map);
    const adjustedMaterials = new Set();
    vehicle.model.traverse((object) => {
      if (object.material) adjustedMaterials.add(object.material);
    });
    assert.equal(adjustedMaterials.size, 2);
    for (const material of adjustedMaterials) {
      assert.equal(material.metalness, 0.2, 'brightening does not reduce metallicity further');
      assert.ok(material.roughness >= 0.78, 'aircraft highlights are softer');
      assert.ok(material.emissive.equals(material.color.clone().multiplyScalar(ORNITHOPTER_EMISSIVE_BOOST)),
        'a subtle albedo-matched emissive lift brightens shadowed panels');
      assert.equal(material.emissiveMap, material.map,
        'the lift is modulated by the base-color texture instead of washing panels white');
    }
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter audio player gives each clip exclusive ownership', () => {
  const { audio, context } = createTestAudio();
  assert.equal(audio.play('start'), true);
  const startSource = context.sources[0];
  assert.equal(audio.play('flight', { loop: true }), true);
  assert.equal(startSource.stopped, true, 'startup stops before flight begins');
  const flightSource = context.sources[1];
  assert.equal(context.gainNodes[0].gain.value, 1, 'startup keeps unity gain');
  assert.equal(context.gainNodes[1].gain.value, 0.5, 'flight is attenuated in code');
  assert.equal(audio.finishLoop(), true);
  assert.equal(flightSource.loop, false, 'flight finishes its current loop');
  assert.equal(audio.play('landing'), true);
  assert.equal(flightSource.stopped, true, 'landing stops flight before playback');
  assert.equal(context.gainNodes[2].gain.value, 1, 'landing keeps unity gain');
  assert.equal(audio.current.name, 'landing');
  audio.stop();
  assert.equal(audio.current, null);
});

test('ornithopter scroll zoom moves the camera between bounded distances', () => {
  const zoomedIn = adjustOrnithopterCameraDistance(ORNITHOPTER_CAMERA_DISTANCE, -120);
  const zoomedOut = adjustOrnithopterCameraDistance(ORNITHOPTER_CAMERA_DISTANCE, 120);
  assert.ok(zoomedIn < ORNITHOPTER_CAMERA_DISTANCE);
  assert.ok(zoomedOut > ORNITHOPTER_CAMERA_DISTANCE);
  assert.equal(adjustOrnithopterCameraDistance(ORNITHOPTER_CAMERA_DISTANCE, -100000),
    ORNITHOPTER_CAMERA_MIN_DISTANCE);
  assert.equal(adjustOrnithopterCameraDistance(ORNITHOPTER_CAMERA_DISTANCE, 100000),
    ORNITHOPTER_CAMERA_MAX_DISTANCE);
  assert.equal(adjustOrnithopterCameraDistance(ORNITHOPTER_CAMERA_DISTANCE, 0),
    ORNITHOPTER_CAMERA_DISTANCE);
});

test('ornithopter audio attenuates with camera distance and applies to new clips', () => {
  const { audio, context } = createTestAudio();
  assert.equal(ornithopterDistanceGain(ORNITHOPTER_AUDIO_REFERENCE_DISTANCE), 1);
  assert.ok(ornithopterDistanceGain(12) > 1, 'zooming in makes the aircraft louder');
  assert.ok(ornithopterDistanceGain(48) < 1, 'zooming out makes it quieter');
  assert.equal(ornithopterDistanceGain(Number.NaN), 1);

  assert.equal(audio.play('flight', { loop: true }), true);
  audio.setDistance(12);
  const closeGain = context.gainNodes[0].gain.value;
  assert.ok(closeGain > 0.5);
  audio.setDistance(48);
  assert.ok(context.gainNodes[0].gain.value < closeGain);
  assert.equal(audio.play('start'), true);
  assert.ok(Math.abs(context.gainNodes[1].gain.value - ornithopterDistanceGain(48)) < 1e-9,
    'startup and landing use the same listener attenuation');
  audio.stop();
});

test('flight audio keeps its original rate while the animation follows motion', () => {
  const asset = createAsset();
  const { audio, context } = createTestAudio({ start: 1, flight: 6, landing: 20 });
  const vehicle = createVehicle(asset, { audio });
  try {
    vehicle.enter();
    advanceAudioFrames(vehicle, context, START_DURATION);
    advanceAudioFrames(vehicle, context, LIFTOFF_DURATION);
    assert.equal(vehicle.mode, 'flying');
    const flightSource = context.sources[1];
    assert.equal(flightSource.playbackRate.value, 1);
    assert.equal(audio.current.gainNode.gain.value, 0.5);

    vehicle.velocity.set(36, 0, 0);
    vehicle.update(1 / 60, {});
    assert.equal(vehicle.flightAnimationRate(), 1.25);
    assert.equal(flightSource.playbackRate.value, 1, 'horizontal motion does not pitch the audio');

    vehicle.velocity.set(0, -10, 0);
    vehicle.update(1 / 60, { down: true });
    assert.equal(vehicle.flightAnimationRate(), 1.5);
    assert.equal(flightSource.playbackRate.value, 1, 'diving does not stretch the audio');

    vehicle.velocity.set(0, 10, 0);
    vehicle.update(1 / 60, { up: true });
    assert.equal(vehicle.flightAnimationRate(), 1);
    assert.equal(flightSource.playbackRate.value, 1, 'hover and climb keep the original audio');
  } finally {
    audio.stop();
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter starts flight after the startup clip ends naturally', () => {
  const asset = createAsset();
  const { audio, context } = createTestAudio({ start: 30, flight: 6, landing: 12 });
  const vehicle = createVehicle(asset, { audio });
  try {
    vehicle.enter();
    context.currentTime += START_DURATION;
    vehicle.update(START_DURATION);
    context.currentTime += LIFTOFF_DURATION;
    vehicle.update(LIFTOFF_DURATION);
    assert.equal(vehicle.mode, 'liftoff');
    assert.equal(audio.current.name, 'start');
    context.currentTime += 14;
    vehicle.update(1 / 60);
    assert.equal(vehicle.mode, 'flying');
    assert.equal(audio.current.name, 'flight');
    assert.equal(context.sources[0].stopped, false, 'startup is not cut off at the flight boundary');
  } finally {
    audio.stop();
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter gradually levels pitch and roll throughout liftoff', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  const initialPitch = 0.18;
  const initialRoll = -0.12;
  try {
    vehicle.enter();
    vehicle.takeoffPitch = initialPitch;
    vehicle.takeoffRoll = initialRoll;
    vehicle.pitch = initialPitch;
    vehicle.roll = initialRoll;
    advance(vehicle, START_DURATION);
    assert.equal(vehicle.mode, 'liftoff');
    assert.equal(vehicle.pitch, initialPitch);
    assert.equal(vehicle.roll, initialRoll);

    vehicle.update(LIFTOFF_DURATION * 0.5);
    assert.ok(Math.abs(vehicle.pitch - initialPitch * 0.5) < 1e-6);
    assert.ok(Math.abs(vehicle.roll - initialRoll * 0.5) < 1e-6);
    const earlierPitch = vehicle.pitch;
    const earlierRoll = vehicle.roll;
    vehicle.update(1);
    assert.ok(Math.abs(vehicle.pitch) < Math.abs(earlierPitch));
    assert.ok(Math.abs(vehicle.roll) < Math.abs(earlierRoll));

    vehicle.update(LIFTOFF_DURATION);
    assert.equal(vehicle.mode, 'flying');
    assert.equal(vehicle.pitch, 0, 'the flight clip starts level');
    assert.equal(vehicle.roll, 0, 'the flight clip starts level');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter landing waits for the flight loop, power-down, and landing audio', () => {
  const asset = createAsset();
  const { audio, context } = createTestAudio({ start: 1, flight: 6, landing: 20 });
  const vehicle = createVehicle(asset, { audio });
  try {
    vehicle.enter();
    assert.equal(audio.current.name, 'start');
    advanceAudioFrames(vehicle, context, START_DURATION);
    assert.equal(vehicle.mode, 'liftoff');
    advanceAudioFrames(vehicle, context, LIFTOFF_DURATION);
    assert.equal(vehicle.mode, 'flying');
    assert.equal(audio.current.name, 'flight');
    assert.equal(audio.current.loop, true);

    advanceAudioFrames(vehicle, context, 2);
    vehicle.position.y = 1;
    vehicle.pitch = 0;
    vehicle.roll = 0;
    vehicle.velocity.set(0, 0, 0);
    assert.equal(vehicle.requestLanding(), true);
    assert.equal(vehicle.mode, 'touchdown');
    assert.equal(vehicle.landingPending, true);
    assert.equal(audio.current.name, 'flight');
    assert.equal(audio.current.loop, false);
    assert.equal(vehicle.requestLanding(), false, 'a pending landing cannot be restarted');

    advanceAudioFrames(vehicle, context, 1);
    assert.equal(vehicle.landingPending, true, 'the current flight loop is still playing');
    assert.equal(audio.current.name, 'flight');
    advanceAudioFrames(vehicle, context, 3);
    assert.equal(vehicle.landingPending, false, 'touchdown starts at the loop boundary');
    assert.equal(audio.current.name, 'landing');
    assert.equal(context.sources[1].stopped, false, 'the flight loop ends naturally before landing audio');

    const landedEvent = advanceAudioFrames(vehicle, context, 10);
    assert.equal(landedEvent, 'landed');
    assert.equal(vehicle.mode, 'powerdown', 'power-down starts after touchdown');
    assert.equal(audio.current.name, 'landing', 'landing audio may continue during power-down');

    advanceAudioFrames(vehicle, context, asset.animations.powerdown.duration);
    assert.equal(vehicle.mode, 'powerdown',
      'the cockpit remains locked while landing audio outlasts power-down');
    assert.equal(audio.current.name, 'landing');

    let readyEvent = null;
    for (let frame = 0; frame < 600 && !readyEvent; frame += 1) {
      context.currentTime += 1 / 60;
      readyEvent = vehicle.update(1 / 60, {});
    }
    assert.equal(readyEvent, 'ready', 'ready is emitted only after both sequences finish');
    assert.equal(vehicle.mode, 'parked');
    assert.equal(audio.current, null);
  } finally {
    audio.stop();
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter camera target follows the wing pivot in vehicle space', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.position.set(10, 20, 30);
    vehicle.yaw = Math.PI / 2;
    vehicle.syncTransform();
    const landedTarget = vehicle.cameraTarget();
    const expectedLanded = asset.cameraPivots.landed.clone()
      .applyMatrix4(vehicle.group.matrixWorld);
    assert.ok(landedTarget.distanceTo(expectedLanded) < 1e-6);

    vehicle.mode = 'flying';
    const flyingTarget = vehicle.cameraTarget();
    const expectedFlying = asset.cameraPivots.flying.clone()
      .applyMatrix4(vehicle.group.matrixWorld);
    assert.ok(flyingTarget.distanceTo(expectedFlying) < 1e-6);
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter collision blocks the fuselage but not the moving wing area', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  const player = {
    position: new THREE.Vector3(0, 0, 20),
    verticalVelocity: 0,
    grounded: true,
  };
  const move = () => updatePlayerMotion(player, {
    dt: 1,
    direction: { x: 0, z: -1 },
    speed: 10,
    colliders: [vehicle.collider],
    heightAt: () => 0,
    playArea: 100,
  });
  try {
    move();
    assert.ok(Math.abs(player.position.z - 10) < 0.01, 'wing area must remain walkable');
    move();
    assert.ok(player.position.z >= 7.8, 'fuselage side hull must block the walker');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter waits for start and liftoff, then flies and lands only on request', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    assert.equal(vehicle.mode, 'parked');
    assert.equal(vehicle.enter(), true);
    assert.equal(vehicle.mode, 'starting');
    assert.equal(vehicle.enter(), false);
    advance(vehicle, START_DURATION, { forward: true, up: true });
    assert.equal(vehicle.mode, 'liftoff');
    assert.equal(vehicle.position.x, 0, 'controls stay locked during start');
    assert.equal(vehicle.position.y, 0);
    advance(vehicle, 1, { forward: true, up: true });
    assert.equal(vehicle.position.x, 0, 'controls stay locked during liftoff');
    assert.ok(vehicle.position.y > 0);
    advance(vehicle, LIFTOFF_DURATION - 1);
    assert.equal(vehicle.mode, 'flying');
    assert.ok(vehicle.position.y > 7.9);
    assert.equal(vehicle.velocity.length(), 0, 'liftoff hands off without an impulse');

    const startX = vehicle.position.x;
    advance(vehicle, 1, { forward: true, up: true });
    assert.ok(vehicle.position.x > startX + 1);
    assert.ok(vehicle.velocity.y > 0);

    vehicle.position.y = 1;
    vehicle.pitch = 0;
    vehicle.velocity.set(0, 0, 0);
    vehicle.flightTime = 2;
    assert.equal(vehicle.update(1 / 60, { down: true }), null);
    assert.equal(vehicle.mode, 'flying', 'low altitude must not start an animation');
    assert.equal(vehicle.canRequestLanding(), true);
    assert.equal(vehicle.requestLanding(), true);
    assert.equal(vehicle.mode, 'touchdown');

    let landed = false;
    for (let frame = 0; frame < 700; frame += 1) {
      if (vehicle.update(1 / 60, {}) === 'landed') {
        landed = true;
        break;
      }
    }
    assert.equal(landed, true);
    assert.equal(vehicle.mode, 'powerdown');
    assert.equal(vehicle.position.y, 0);
    assert.equal(vehicle.enter(), false, 'power-down must lock re-entry');

    let ready = false;
    for (let frame = 0; frame < 500; frame += 1) {
      if (vehicle.update(1 / 60, {}) === 'ready') {
        ready = true;
        break;
      }
    }
    assert.equal(ready, true);
    assert.equal(vehicle.mode, 'parked');
    assert.equal(vehicle.enter(), true);
    assert.ok(Object.values(vehicle.collider).every((value) => (
      typeof value !== 'number' || Number.isFinite(value)
    )));
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter force model trades climb airspeed for a faster nose-down dive', () => {
  const asset = createAsset();
  // Keep the three-second probe away from terrain and world-height limits so
  // it measures aerodynamic forces rather than contact response.
  const ground = -1e6;
  const vehicle = createVehicle(asset, { heightAt: () => ground, playArea: 1e6 });
  assert.equal(FLIGHT_SPEED, 36, 'the cruise tuning reference remains unchanged');
  const settle = (controls) => {
    vehicle.mode = 'flying';
    vehicle.position.set(0, ground + 100, 0);
    vehicle.velocity.set(0, 0, 0);
    vehicle.yaw = 0;
    vehicle.pitch = 0;
    vehicle.roll = 0;
    vehicle.angularVelocity.set(0, 0, 0);
    vehicle.diveRecovery = null;
    vehicle.diveInputHeld = false;
    vehicle.syncTransform();
    vehicle.updateCollider();
    for (let frame = 0; frame < 180; frame += 1) vehicle.updateFlight(1 / 60, controls);
    return {
      horizontal: Math.hypot(vehicle.velocity.x, vehicle.velocity.z),
      total: vehicle.velocity.length(),
      pitch: vehicle.pitch,
    };
  };
  try {
    const level = settle({ forward: true });
    const climb = settle({ forward: true, up: true });
    const dive = settle({ forward: true, down: true });
    const reverseDive = settle({ back: true, down: true });
    assert.ok(level.horizontal > 0);
    assert.ok(climb.horizontal < level.horizontal, 'climbing diverts energy from forward airspeed');
    assert.ok(climb.pitch > 0, 'climb attitude is nose-up');
    assert.ok(dive.horizontal > level.horizontal * 1.1, 'the dive gains forward airspeed');
    assert.ok(dive.total > level.total, 'gravity and thrust increase total dive speed');
    assert.ok(dive.pitch < 0, 'descent attitude is nose-down');
    assert.ok(reverseDive.pitch > 0, 'reverse descent attitude follows the tail-first travel direction');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('dive recovery uses bounded braking instead of assigning a speed ramp', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 100, 0);
    vehicle.playArea = 10000;
    vehicle.velocity.set(FLIGHT_SPEED * 2, 0, 0);
    vehicle.diveInputHeld = true;
    vehicle.updateFlight(1 / 60, { forward: true });
    assert.ok(vehicle.diveRecovery, 'Shift release starts the recovery timer');
    assert.ok(vehicle.velocity.length() < FLIGHT_SPEED * 2,
      'recovery applies a braking force on the release frame');
    const initialSpeed = vehicle.velocity.length();
    for (let frame = 0; frame < 300; frame += 1) {
      vehicle.updateFlight(1 / 60, { forward: true });
    }
    assert.equal(vehicle.diveRecovery, null, 'the bounded recovery schedule expires');
    assert.ok(vehicle.velocity.length() < initialSpeed, 'drag and braking reduce momentum');
    assert.notEqual(vehicle.velocity.length(), 35, 'the final speed is not a scripted assignment');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('opposing input brakes dive momentum before reverse thrust', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 100, 0);
    vehicle.playArea = 10000;
    vehicle.velocity.set(FLIGHT_SPEED * 2, 0, 0);
    vehicle.diveInputHeld = true;
    vehicle.diveRecovery = { elapsed: 0 };

    vehicle.updateFlight(1 / 60, { back: true });
    assert.ok(vehicle.velocity.x > 0, 'the first reverse-input frame still moves forward');
    assert.ok(vehicle.velocity.x < FLIGHT_SPEED * 2,
      'reverse input applies a braking force instead of redirecting velocity');
    assert.equal(vehicle.diveRecovery, null,
      'the old heading cannot restore dive speed during the reversal');

    // At dive speed the bounded brake takes several seconds to remove the old
    // momentum. Reverse thrust starts only after that momentum crosses zero.
    for (let frame = 1; frame < 240; frame += 1) {
      vehicle.updateFlight(1 / 60, { back: true });
    }
    assert.ok(vehicle.velocity.x < 0, 'reverse thrust begins after forward momentum is bled off');
    assert.ok(vehicle.velocity.x > -15, 'reverse motion starts gently rather than snapping to full speed');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter strafes with A/D in every flight mode and yaws with Q/E', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  const resetFlight = () => {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 50, 0);
    vehicle.velocity.set(0, 0, 0);
    vehicle.yaw = 0;
    vehicle.pitch = 0;
    vehicle.roll = 0;
    vehicle.angularVelocity.set(0, 0, 0);
    vehicle.diveRecovery = null;
    vehicle.diveInputHeld = false;
    vehicle.syncTransform();
    vehicle.updateCollider();
  };
  try {
    resetFlight();
    vehicle.updateFlight(1 / 60, { left: true });
    assert.equal(vehicle.yaw, 0, 'hovering A must not yaw the aircraft');
    assert.ok(vehicle.position.z < 0, 'hovering A moves left relative to the aircraft');

    resetFlight();
    vehicle.updateFlight(1 / 60, { right: true });
    assert.equal(vehicle.yaw, 0, 'hovering D must not yaw the aircraft');
    assert.ok(vehicle.position.z > 0, 'hovering D moves right relative to the aircraft');

    resetFlight();
    vehicle.updateFlight(1 / 60, { forward: true, left: true });
    assert.ok(Math.abs(vehicle.yaw) < 1e-8, 'A strafes instead of yawing while W is held');
    assert.ok(vehicle.position.x > 0 && vehicle.position.z < 0,
      'W and A provide combined forward and left motion');

    resetFlight();
    vehicle.updateFlight(1 / 60, { back: true, right: true });
    assert.ok(Math.abs(vehicle.yaw) < 1e-8, 'D strafes instead of yawing while S is held');
    assert.ok(vehicle.position.x < 0 && vehicle.position.z > 0,
      'S and D provide combined reverse and right motion');

    resetFlight();
    vehicle.updateFlight(1 / 60, { yawLeft: true });
    assert.ok(vehicle.yaw > 0, 'Q yaws left from a hover');

    resetFlight();
    vehicle.updateFlight(1 / 60, { yawRight: true });
    assert.ok(vehicle.yaw < 0, 'E yaws right from a hover');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('flight attitude keeps rendered and integrated orientations aligned', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset, { heightAt: () => -1e6, playArea: 1e6 });
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, -1e6 + 100, 0);
    for (let frame = 0; frame < 60; frame += 1) {
      vehicle.updateFlight(1 / 60, { forward: true, left: true, up: true });
    }
    const rendered = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(vehicle.roll, vehicle.yaw, vehicle.pitch, 'YXZ'),
    );
    assert.ok(vehicle.group.quaternion.angleTo(rendered) < 1e-6);
    assert.ok(vehicle.group.quaternion.angleTo(vehicle.orientation) < 1e-6,
      'the integrator quaternion and collision transform use the same convention');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('vehicle substepping is consistent at 30, 60, and 144 Hz', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset, { heightAt: () => -1e6, playArea: 1e6 });
  const run = (hz) => {
    vehicle.mode = 'flying';
    vehicle.position.set(0, -1e6 + 100, 0);
    vehicle.velocity.set(FLIGHT_SPEED, 0, 0);
    vehicle.yaw = 0;
    vehicle.pitch = 0;
    vehicle.roll = 0;
    vehicle.angularVelocity.set(0, 0, 0);
    vehicle.diveRecovery = null;
    vehicle.diveInputHeld = false;
    vehicle.syncTransform();
    vehicle.updateCollider();
    for (let frame = 0; frame < hz * 2; frame += 1) {
      vehicle.updateFlight(1 / hz, { forward: true, left: true, up: true });
    }
    return {
      position: vehicle.position.clone(),
      velocity: vehicle.velocity.clone(),
    };
  };
  try {
    const reference = run(30);
    for (const hz of [60, 144]) {
      const state = run(hz);
      assert.ok(state.position.distanceTo(reference.position) < 0.5,
        `${hz} Hz preserves the substepped trajectory`);
      assert.ok(state.velocity.distanceTo(reference.velocity) < 0.2,
        `${hz} Hz preserves the substepped velocity`);
    }
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter rejects high-altitude landing and maps keyboard flight controls', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.enter();
    vehicle.update(START_DURATION, {});
    vehicle.update(LIFTOFF_DURATION, {});
    assert.equal(vehicle.mode, 'flying');
    assert.equal(vehicle.requestLanding(), false);
    vehicle.position.y = 2;
    assert.equal(vehicle.requestLanding(), true);
    const keys = new Set(['KeyW', 'KeyA', 'KeyQ', 'KeyE', 'KeyX', 'Space', 'ShiftRight']);
    assert.deepEqual(flightControlsFromKeys(keys), {
      forward: true,
      back: false,
      left: true,
      right: false,
      yawLeft: true,
      yawRight: true,
      up: true,
      down: true,
    });
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('landing requires a slow level approach and retains accepted momentum', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 1, 0);
    vehicle.pitch = 0;
    vehicle.roll = 0;
    vehicle.velocity.set(12, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    assert.equal(vehicle.landingSafetyReason(), 'speed');
    assert.equal(vehicle.requestLanding(), false);
    assert.equal(vehicle.velocity.x, 12, 'a rejected request does not erase momentum');

    vehicle.velocity.set(0, -6, 0);
    assert.equal(vehicle.landingSafetyReason(), 'vertical');
    vehicle.velocity.set(0, 6, 0);
    assert.equal(vehicle.landingSafetyReason(), 'vertical');
    vehicle.velocity.set(0, 0, 0);
    vehicle.pitch = 0.3;
    assert.equal(vehicle.landingSafetyReason(), 'attitude');

    vehicle.pitch = 0;
    vehicle.velocity.set(2, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    assert.equal(vehicle.requestLanding(), true);
    assert.equal(vehicle.mode, 'touchdown');
    assert.equal(vehicle.velocity.x, 2, 'an accepted flare keeps its dynamic momentum');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('low-altitude Shift provides a level landing approach', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 1, 0);
    vehicle.pitch = -0.28;
    vehicle.roll = 0;
    vehicle.velocity.set(0, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    assert.equal(vehicle.landingSafetyReason(), 'attitude');

    for (let frame = 0; frame < 180; frame += 1) {
      vehicle.updateFlight(1 / 60, { down: true });
    }
    assert.ok(Math.abs(vehicle.pitch) < MAX_LANDING_TILT,
      'the approach assist removes the nose-down dive attitude');
    assert.ok(Math.abs(vehicle.velocity.y) <= 5,
      'damped descent remains inside the landing gate');
    assert.equal(vehicle.landingSafetyReason(), null);
    assert.equal(vehicle.requestLanding(), true,
      'a pilot can settle with Shift and then request touchdown');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('contact and world bounds preserve tangential motion', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.velocity.set(3, -4, 5);
    vehicle.applyContactResponse(new THREE.Vector3(0, 1, 0), 0.1);
    assert.ok(Math.abs(vehicle.velocity.x - 2.7) < 1e-6);
    assert.ok(Math.abs(vehicle.velocity.z - 4.5) < 1e-6);
    assert.equal(vehicle.velocity.y, 0, 'only inward normal velocity is removed');

    vehicle.position.set(vehicle.playArea + 1, 100, 0);
    vehicle.velocity.set(10, 2, 5);
    vehicle.applyFlightBounds();
    assert.equal(vehicle.position.x, vehicle.playArea);
    assert.equal(vehicle.velocity.x, 0, 'outward boundary velocity is cleared');
    assert.equal(vehicle.velocity.y, 2);
    assert.equal(vehicle.velocity.z, 5, 'the boundary does not zero tangential motion');

    vehicle.mode = 'touchdown';
    vehicle.position.y = -1;
    vehicle.velocity.y = -2;
    vehicle.applyFlightBounds();
    assert.equal(vehicle.position.y, -1,
      'grounded transitions may reach the normalized parking origin');
    assert.equal(vehicle.velocity.y, -2, 'ground contact does not inject an impulse');
    vehicle.mode = 'flying';
    vehicle.applyFlightBounds();
    assert.equal(vehicle.position.y, 0.25, 'ordinary flight retains its minimum height');
    assert.equal(vehicle.velocity.y, 0);
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('oblique swept contacts retain tangential momentum', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    const hull = makeHarvesterHull(
      new THREE.Matrix4(),
      new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)),
    );
    vehicle.fuselageHull = hull;
    vehicle.bodyBounds = new THREE.Box3(
      new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1),
    );
    vehicle.assetWingBoxes = { landed: [], flying: [] };
    vehicle.localWingBoxes = [];
    vehicle.heightAt = () => -100;
    vehicle.mode = 'flying';
    vehicle.position.set(0, 0, 0);
    vehicle.velocity.set(10, 0, 5);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const previous = vehicle.getFlightBounds();
    const previousPosition = vehicle.position.clone();
    vehicle.position.addScaledVector(vehicle.velocity, 0.5);
    vehicle.syncTransform();
    vehicle.updateCollider();
    vehicle.worldColliders = [{
      minX: 5, maxX: 10, minY: -10, maxY: 10, minZ: -10, maxZ: 10,
    }];
    vehicle.resolveFlightCollisions(previous, previousPosition);
    assert.ok(Math.abs(vehicle.velocity.x) < 1e-6, 'the inward X component is removed');
    assert.ok(vehicle.velocity.z > 4 && vehicle.velocity.z < 5,
      `the tangential Z component remains subject only to friction: ${vehicle.velocity.toArray()}`);
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

function createAnimatedWingAsset() {
  const source = new THREE.Group();
  source.add(new THREE.Mesh(
    new THREE.BoxGeometry(4, 2, 2),
    new THREE.MeshStandardMaterial({ name: 'MAIN.001' }),
  ));
  const rotor = new THREE.Object3D();
  rotor.name = 'WingRotor';
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(4, 1, 20),
    new THREE.MeshStandardMaterial({ name: 'BLADES' }),
  );
  rotor.add(wing);
  source.add(rotor);
  const duration = 33.79166793823242;
  const times = [0, 11, 16, 18, 28, duration];
  const values = [];
  for (const angle of [0, 0, Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2]) {
    const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    values.push(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  }
  const clip = new THREE.AnimationClip('wing-flight', duration, [
    new THREE.QuaternionKeyframeTrack('WingRotor.quaternion', times, values),
  ]);
  return normalizeOrnithopterModel(source, [clip]);
}

test('ornithopter wing boxes follow the deployed animation pose', () => {
  const asset = createAnimatedWingAsset();
  const vehicle = createVehicle(asset);
  try {
    const parked = vehicle.wingColliders.map((collider) => ({
      x: collider.maxX - collider.minX,
      z: collider.maxZ - collider.minZ,
    }));
    vehicle.mode = 'flying';
    vehicle.playAction('flying', THREE.LoopRepeat);
    vehicle.mixer.update(0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const flying = vehicle.wingColliders.map((collider) => ({
      x: collider.maxX - collider.minX,
      z: collider.maxZ - collider.minZ,
    }));
    assert.ok(parked.every((box) => box.z > box.x));
    assert.ok(flying.every((box) => box.x > box.z),
      'the collision boxes rotate with the wing nodes');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter resolves world side, top, and wing-only collisions', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 50, 0);
    vehicle.velocity.set(36, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const previous = vehicle.getFlightBounds();
    vehicle.position.x = 18;
    vehicle.syncTransform();
    vehicle.updateCollider();
    vehicle.worldColliders = [{
      minX: 20, maxX: 25, minY: 40, maxY: 60, minZ: -20, maxZ: 20,
    }];
    vehicle.resolveFlightCollisions(previous);
    assert.ok(vehicle.position.x < 18, 'the fuselage is pushed out of the obstacle');
    assert.equal(vehicle.velocity.x, 0);

    vehicle.position.set(0, 12, 0);
    vehicle.velocity.set(0, -5, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const aboveRock = vehicle.getFlightBounds();
    vehicle.position.y = 9;
    vehicle.syncTransform();
    vehicle.updateCollider();
    vehicle.worldColliders = [{
      minX: -5, maxX: 5, minY: 0, maxY: 10, minZ: -5, maxZ: 5,
    }];
    vehicle.resolveFlightCollisions(aboveRock);
    assert.ok(vehicle.position.y >= 10, 'the aircraft lands on the obstacle top');
    assert.equal(vehicle.velocity.y, 0);

    vehicle.position.set(0, 0, -50);
    vehicle.velocity.set(0, 0, 10);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const beforeWingStep = vehicle.getFlightBounds();
    vehicle.position.z = 10;
    vehicle.syncTransform();
    vehicle.updateCollider();
    vehicle.worldColliders = [{
      minX: -5, maxX: 5, minY: 4, maxY: 6, minZ: 30, maxZ: 35,
    }];
    vehicle.resolveFlightCollisions(beforeWingStep);
    assert.ok(vehicle.position.z < 10, 'a wing box collides even outside the fuselage');
    assert.equal(vehicle.velocity.z, 0);
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('oriented harvester hulls do not collide through empty AABB corners', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    const yaw = Math.PI / 4;
    const worldHull = makeHarvesterHull(
      new THREE.Matrix4().makeRotationY(yaw),
      new THREE.Box3(new THREE.Vector3(-5, -2, -2), new THREE.Vector3(5, 2, 2)),
    );
    const aircraftHull = makeHarvesterHull(
      new THREE.Matrix4(),
      new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)),
    );
    vehicle.fuselageHull = aircraftHull;
    vehicle.bodyBounds = new THREE.Box3(
      new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1),
    );
    vehicle.assetWingBoxes = { landed: [], flying: [] };
    vehicle.localWingBoxes = [];
    vehicle.worldColliders = [worldHull];
    vehicle.heightAt = () => -100;
    vehicle.mode = 'flying';
    vehicle.yaw = yaw;
    // The boxes are one unit apart in their local Z axis. Their world AABBs
    // overlap, but the oriented solids do not.
    vehicle.position.set(Math.sin(yaw) * 4, 0, Math.cos(yaw) * 4);
    vehicle.velocity.set(0, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const previous = vehicle.getFlightBounds();
    const separated = vehicle.position.clone();
    vehicle.resolveFlightCollisions(previous);
    assert.ok(vehicle.position.distanceTo(separated) < 1e-6,
      'overlapping world AABBs alone must not push the aircraft');

    vehicle.position.set(Math.sin(yaw) * 2, 0, Math.cos(yaw) * 2);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const beforeContact = vehicle.getFlightBounds();
    const contactStart = vehicle.position.clone();
    vehicle.resolveFlightCollisions(beforeContact);
    assert.ok(vehicle.position.distanceTo(contactStart) > 0.001,
      'actual oriented-hull contact still resolves');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('closed hull containment is detected and rolled back to the approached side', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    const worldHull = makeHarvesterHull(
      new THREE.Matrix4(),
      new THREE.Box3(new THREE.Vector3(-5, -5, -5), new THREE.Vector3(5, 5, 5)),
    );
    const aircraftHull = makeHarvesterHull(
      new THREE.Matrix4(),
      new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)),
    );
    vehicle.fuselageHull = aircraftHull;
    vehicle.bodyBounds = new THREE.Box3(
      new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1),
    );
    vehicle.assetWingBoxes = { landed: [], flying: [] };
    vehicle.localWingBoxes = [];
    vehicle.worldColliders = [worldHull];
    vehicle.heightAt = () => -100;
    vehicle.mode = 'flying';
    vehicle.position.set(10, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    const previous = vehicle.getFlightBounds();
    const previousPosition = vehicle.position.clone();
    vehicle.position.set(0, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    vehicle.resolveFlightCollisions(previous, previousPosition);
    assert.ok(vehicle.position.x > 5, 'an enclosed aircraft is pushed back to the approached side');
    assert.ok(Number.isFinite(vehicle.position.x + vehicle.position.y + vehicle.position.z));
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('parking search finds natural clearance instead of clamping a steep spawn', () => {
  const asset = createAsset();
  const vehicle = new OrnithopterVehicle(asset, {
    site: { x: 0, z: 0, yaw: 0 },
    heightAt: (x, z) => 0.5 * (x + z) * Math.exp(-(x * x + z * z) / 32),
    playArea: 100,
  });
  try {
    assert.ok(vehicle.spawnPose.tilt <= MAX_LANDING_TILT + 1e-6);
    const pose = vehicle.evaluateParkingPose(
      vehicle.spawnPose.x,
      vehicle.spawnPose.z,
      vehicle.spawnPose.yaw,
      [vehicle.assetWingBoxes.landed],
      Infinity,
    );
    assert.equal(pose.safe, true, 'the spawn pose is safe without a clamp fallback');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter rejects sloped landings and rests on collision support', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 1, 0);
    vehicle.pitch = 0;
    vehicle.roll = 0;
    vehicle.velocity.set(0, 0, 0);
    vehicle.heightAt = (x) => x * 0.5;
    assert.equal(vehicle.canRequestLanding(), false);
    assert.equal(vehicle.requestLanding(), false);

    vehicle.heightAt = () => 0;
    vehicle.worldColliders = [{
      minX: -5, maxX: 5, minY: 0, maxY: 5, minZ: -5, maxZ: 5,
    }];
    vehicle.mode = 'parked';
    vehicle.position.set(0, 10, 0);
    vehicle.restOnSurface();
    assert.equal(vehicle.position.y, 5, 'parked aircraft uses rock support like the player');
    vehicle.update(1 / 60, {});
    assert.equal(vehicle.position.y, 5, 'parked updates preserve collision support');
    vehicle.mode = 'powerdown';
    vehicle.position.y = 10;
    vehicle.update(1 / 60, {});
    assert.equal(vehicle.position.y, 5, 'power-down maintains collision support');

    vehicle.mode = 'flying';
    vehicle.position.set(0, 10, 0);
    vehicle.velocity.set(3, 4, 12);
    const readouts = vehicle.flightReadouts();
    assert.equal(readouts.speed, 13);
    assert.equal(readouts.altitude, 5, 'altitude is above the supporting rock');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('gentle slopes align the landing pose and flight animation rates match motion', () => {
  const asset = createAsset();
  const vehicle = createVehicle(asset);
  try {
    vehicle.mode = 'flying';
    vehicle.position.set(0, 2, 0);
    vehicle.velocity.set(0, 0, 0);
    vehicle.heightAt = (x, z) => x * 0.1 + z * 0.05;
    const pose = vehicle.evaluateParkingPose(
      0, 0, 0.7, [vehicle.assetWingBoxes.landed], 3,
    );
    assert.equal(pose.safe, true, 'a gentle non-flat site is landable');
    assert.ok(pose.tilt <= MAX_LANDING_TILT + 1e-6);
    assert.ok(Math.abs(pose.pitch) > 0, 'the aircraft aligns with the slope');

    vehicle.heightAt = (x, z) => x * 0.5 + z * 0.5;
    const steep = vehicle.evaluateParkingPose(
      0, 0, 0.7, [vehicle.assetWingBoxes.landed], 3,
    );
    const clamped = vehicle.evaluateParkingPose(
      0, 0, 0.7, [vehicle.assetWingBoxes.landed], 3, { clampTilt: true },
    );
    assert.ok(steep.tilt > MAX_LANDING_TILT);
    assert.equal(steep.safe, false, 'a steep natural surface is not landable');
    assert.ok(clamped.tilt <= MAX_LANDING_TILT + 1e-6,
      'combined pitch and roll never exceed ten degrees');

    vehicle.velocity.set(0, 0, 0);
    assert.equal(vehicle.flightAnimationRate(), 1, 'hovering uses normal speed');
    vehicle.velocity.set(0, 4, 0);
    assert.equal(vehicle.flightAnimationRate(), 1, 'gaining altitude uses normal speed');
    vehicle.velocity.set(FLIGHT_SPEED, 4, 0);
    assert.equal(vehicle.flightAnimationRate(), 1, 'climbing takes priority over horizontal motion');
    vehicle.velocity.set(FLIGHT_SPEED, 0, 0);
    assert.equal(vehicle.flightAnimationRate(), 1.25, 'horizontal movement is 25% faster');
    vehicle.velocity.set(FLIGHT_SPEED * 2, 0, 0);
    assert.equal(vehicle.flightAnimationRate(), 1.25, 'movement rate does not grow with speed');
    vehicle.velocity.set(FLIGHT_SPEED, -4, 0);
    assert.equal(vehicle.flightAnimationRate(), 1.5, 'a dive is 50% faster');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('optimized ornithopter asset retains skinned stages and a compact real fuselage hull', async () => {
  const assetUrl = new URL('../assets/ornithopter/scene.gltf', import.meta.url);
  const source = JSON.parse(readFileSync(assetUrl, 'utf8'));
  assert.equal(source.buffers[0].uri, 'scene.bin');
  assert.equal(source.animations.length, 1);
  assert.equal(source.animations[0].channels.length, 59);
  assert.equal(source.skins[0].joints.length, 46);
  assert.equal(source.extensionsRequired, undefined);
  assert.equal(source.asset.extras.license, 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)');
  assert.equal(source.asset.extras.optimizedTriangles, 177791);
  assert.equal(source.images.length, 5);
  assert.ok(source.images.every((image) => image.uri.startsWith('textures/') && image.uri.endsWith('_baseColor.png')));
  assert.ok(source.images.every((image) => existsSync(new URL(`../assets/ornithopter/${image.uri}`, import.meta.url))));
  assert.ok(source.materials.every((material) => !material.normalTexture
    && !material.pbrMetallicRoughness.metallicRoughnessTexture));

  // Parse the actual geometry and animation in Node without asking for images.
  source.buffers[0].uri = `data:application/octet-stream;base64,${readFileSync(new URL('../assets/ornithopter/scene.bin', import.meta.url)).toString('base64')}`;
  delete source.images;
  delete source.textures;
  delete source.samplers;
  for (const material of source.materials) {
    for (const key of Object.keys(material)) {
      if (key.toLowerCase().includes('texture')) delete material[key];
    }
    for (const key of Object.keys(material.pbrMetallicRoughness)) {
      if (key.toLowerCase().includes('texture')) delete material.pbrMetallicRoughness[key];
    }
  }
  const previousProgressEvent = globalThis.ProgressEvent;
  globalThis.ProgressEvent ??= class ProgressEvent {
    constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
  };
  let asset;
  let vehicle;
  try {
    const gltf = await new GLTFLoader().parseAsync(JSON.stringify(source), '');
    asset = normalizeOrnithopterModel(gltf.scene, gltf.animations);
    assert.equal(asset.sourceDuration, 33.79166793823242);
    assert.equal(asset.animations.flying.tracks.length, 59);
    assert.equal(asset.animations.start.duration, 11);
    assert.equal(asset.animations.liftoff.duration, 5);
    assert.equal(asset.animations.flying.duration, 6);
    assert.equal(asset.animations.touchdown.duration, 10);
    assert.ok(asset.cameraPivots.flying.x > asset.cameraPivots.landed.x);
    assert.ok(Math.abs(asset.cameraPivots.flying.y - asset.cameraPivots.landed.y) < 1,
      'root translation is not counted again as takeoff altitude');
    const rootTrack = asset.animations.liftoff.tracks.find(
      (track) => track.name === 'Bone044_01.position',
    );
    assert.ok(rootTrack, 'the real skeleton-root track is retained');
    const landedRoot = Array.from(rootTrack.values.slice(0, 3));
    for (let offset = 3; offset < rootTrack.values.length; offset += 3) {
      assert.ok(landedRoot.every((value, axis) => (
        Math.abs(rootTrack.values[offset + axis] - value) < 1e-6
      )), 'the vehicle origin, not the skeleton root, owns takeoff translation');
    }
    for (const name of ['Bone016_016.position', 'Bone018_024.position']) {
      const track = asset.animations.liftoff.tracks.find((candidate) => candidate.name === name);
      assert.ok(track, `${name} remains present`);
      let articulated = false;
      for (let offset = 3; offset < track.values.length; offset += 3) {
        if (Math.abs(track.values[offset + 1] - track.values[offset - 2]) > 1e-6) {
          articulated = true;
          break;
        }
      }
      assert.ok(articulated, `${name} retains articulated leg motion`);
    }
    assert.ok(asset.fuselageHull.triangles.length / 3 < 1000);
    const fullWidth = asset.localBounds.max.z - asset.localBounds.min.z;
    const hullWidth = asset.fuselageHull.bounds.max.z - asset.fuselageHull.bounds.min.z;
    assert.ok(hullWidth < fullWidth / 2);
    vehicle = new OrnithopterVehicle(asset, { heightAt: () => 0 });
    vehicle.model.traverse((object) => {
      if (!object.material) return;
      assert.equal(object.material.metalness, 0.2);
      assert.ok(object.material.roughness >= 0.78);
      assert.ok(object.material.emissive.equals(
        object.material.color.clone().multiplyScalar(ORNITHOPTER_EMISSIVE_BOOST),
      ));
      assert.equal(object.material.emissiveMap, object.material.map);
      if (object.material.name !== 'MAIN.001') return;
      assert.equal(object.material.transparent, false);
      assert.equal(object.material.depthWrite, true);
      assert.equal(object.material.alphaTest, 0.5);
    });
    assert.equal(vehicle.mode, 'parked');
    assert.ok(Math.abs(vehicle.position.y + asset.bodyBounds.min.y) < 1e-6,
      'the lowest non-wing vertex rests on the support surface');
    assert.equal(vehicle.enter(), true);
    vehicle.update(START_DURATION, {});
    const liftoffStartY = vehicle.position.y;
    vehicle.update(1 / 60, {});
    assert.ok(Math.abs(vehicle.position.y - liftoffStartY) < 0.05,
      'liftoff does not snap away from the parking origin');
    vehicle.update(LIFTOFF_DURATION - 1 / 60, {});
    assert.equal(vehicle.mode, 'flying');
    assert.ok(vehicle.position.y - vehicle.takeoffGround > 7.9);
    const dustEmissions = [];
    vehicle.dust = { emit: (position) => dustEmissions.push(position.clone()) };
    const altitudeAboveGround = vehicle.altitudeAboveGround;
    vehicle.altitudeAboveGround = () => 2;
    vehicle.updateDust(1);
    assert.equal(dustEmissions.length, 4, 'the real animated wings provide four dust emitters');
    const inverse = vehicle.group.matrixWorld.clone().invert();
    for (const position of dustEmissions) {
      const local = position.clone().applyMatrix4(inverse);
      assert.ok(local.toArray().every(Number.isFinite));
      assert.ok(Math.abs(local.z) > asset.bodyBounds.max.z,
        'real-aircraft dust remains outboard of the fuselage');
    }

    vehicle.altitudeAboveGround = altitudeAboveGround;
    vehicle.position.set(0, 1, 0);
    vehicle.pitch = 0;
    vehicle.roll = 0;
    vehicle.velocity.set(0, 0, 0);
    vehicle.syncTransform();
    vehicle.updateCollider();
    assert.equal(vehicle.requestLanding(), true);
    vehicle.update(9.99, {});
    const touchdownEndY = vehicle.position.y;
    vehicle.update(0.01, {});
    assert.equal(vehicle.mode, 'powerdown');
    assert.ok(Math.abs(vehicle.position.y - touchdownEndY) < 0.05,
      'power-down does not snap the origin away from touchdown');
    assert.ok(Math.abs(visualBodyMinY(vehicle.model)) < 0.05,
      'the real articulated fuselage remains in contact at power-down');
  } finally {
    if (previousProgressEvent === undefined) delete globalThis.ProgressEvent;
    else globalThis.ProgressEvent = previousProgressEvent;
    if (vehicle) disposeObject(vehicle.model);
    if (asset) disposeObject(asset.model);
  }
});

test('ornithopter dust follows liftoff, touchdown, and low-altitude flight only', () => {
  const asset = createAsset();
  const emissions = [];
  const dust = {
    emit(position, options) {
      emissions.push({ position: position.clone(), options });
    },
  };
  const vehicle = createVehicle(asset, { dust });
  try {
    vehicle.altitudeAboveGround = () => 2;
    vehicle.mode = 'flying';
    vehicle.position.set(0, 2, 0);
    vehicle.update(0.5);
    assert.equal(emissions.length, 4, 'each wing has inner and tip emitters');
    assert.ok(emissions.every((emission) => emission.options.count > 0));
    assert.ok(emissions.every((emission) => emission.position.y === 0.2));
    const inverse = vehicle.group.matrixWorld.clone().invert();
    for (let index = 0; index < emissions.length; index += 2) {
      const inner = emissions[index].position.clone().applyMatrix4(inverse);
      const tip = emissions[index + 1].position.clone().applyMatrix4(inverse);
      assert.ok(Math.abs(inner.z) > vehicle.bodyBounds.max.z,
        'inner-wing dust stays outboard of the fuselage');
      assert.ok(Math.abs(tip.z) > Math.abs(inner.z), 'tip dust is farther outboard');
      assert.ok(emissions[index + 1].options.size > emissions[index].options.size,
        'wing-tip clouds are bigger than inner-wing clouds');
      assert.ok(emissions[index + 1].options.count > emissions[index].options.count,
        'wing tips receive more particles');
    }

    // At low emission rates, both wings must still receive a cloud. A shared
    // integer count used to give the only particle to side 1.
    emissions.length = 0;
    vehicle.dustEmission = [0.99, 0.99];
    vehicle.updateDust(0.001);
    assert.equal(emissions.length, 2, 'one low-rate cloud is emitted per wing');
    const lowRateLocalZ = emissions.map((emission) => (
      emission.position.clone().applyMatrix4(inverse).z
    ));
    assert.ok(lowRateLocalZ.some((z) => z < 0), 'the left wing emits dust');
    assert.ok(lowRateLocalZ.some((z) => z > 0), 'the right wing emits dust');

    const lowEmissionCount = emissions.length;
    vehicle.altitudeAboveGround = () => ORNITHOPTER_DUST_HEIGHT + 1;
    vehicle.position.y = 100;
    vehicle.update(0.5);
    assert.equal(emissions.length, lowEmissionCount, 'high flight does not emit dust');

    vehicle.mode = 'liftoff';
    vehicle.takeoffGround = 0;
    vehicle.takeoffPitch = 0;
    vehicle.takeoffRoll = 0;
    vehicle.elapsed = 0;
    vehicle.update(0.5);
    assert.ok(emissions.length > lowEmissionCount, 'liftoff emits throughout the animation');

    const liftoffEmissionCount = emissions.length;
    vehicle.mode = 'touchdown';
    vehicle.landingFromY = 8;
    vehicle.landingGround = 0;
    vehicle.landingPitch = 0;
    vehicle.landingRoll = 0;
    vehicle.landingYaw = 0;
    vehicle.elapsed = 0;
    vehicle.update(0.5);
    assert.ok(emissions.length > liftoffEmissionCount, 'touchdown emits throughout the animation');

    const touchdownEmissionCount = emissions.length;
    vehicle.mode = 'parked';
    vehicle.update(0.5);
    assert.equal(emissions.length, touchdownEmissionCount, 'a parked aircraft is quiet');
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});
