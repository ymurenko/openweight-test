import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, PLAY_AREA } from './terrain.js';
import { ORNITHOPTER_SITE } from './sites.js';

export { ORNITHOPTER_SITE } from './sites.js';

export const ORNITHOPTER_MODEL_URL = '/assets/ornithopter/scene.gltf';
export const ORNITHOPTER_LENGTH = 30;
export const ORNITHOPTER_ENTER_RADIUS = 12;
export const TAKEOFF_DURATION = 7;
export const LANDING_START = 29;
export const TAKEOFF_ALTITUDE = 8;
export const LANDING_TRIGGER_HEIGHT = 2.5;

const FLIGHT_SPEED = 24;
const TURN_SPEED = 1.25;
const CLIMB_SPEED = 12;
const DESCENT_SPEED = 10;
const MAX_ALTITUDE = 140;

function smoothStep(value) {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function measureBounds(root) {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  root.traverse((object) => {
    if (!object.isSkinnedMesh) return;
    object.computeBoundingBox();
    if (object.boundingBox) {
      bounds.union(object.boundingBox.clone().applyMatrix4(object.matrixWorld));
    }
  });
  if (bounds.isEmpty()) throw new Error('Ornithopter model has no measurable bounds');
  return bounds;
}

function animationSegment(source, name, start, end) {
  const tracks = source.tracks.map((track) => {
    const times = [start];
    for (const time of track.times) {
      if (time > start && time < end) times.push(time);
    }
    times.push(end);
    const interpolant = track.createInterpolant();
    const values = [];
    for (const time of times) {
      const sample = interpolant.evaluate(time);
      for (let component = 0; component < track.getValueSize(); component += 1) {
        values.push(sample[component]);
      }
    }
    const segmentTrack = track.clone();
    segmentTrack.times = new track.times.constructor(times);
    segmentTrack.values = new track.values.constructor(values);
    segmentTrack.shift(-start);
    return segmentTrack;
  });
  return new THREE.AnimationClip(name, end - start, tracks);
}

function animationSegments(animations) {
  if (!animations?.length) throw new Error('Ornithopter model has no animation clip');
  const source = animations[0];
  return {
    takeoff: animationSegment(source, 'ornithopter-takeoff', 0, TAKEOFF_DURATION),
    flight: animationSegment(source, 'ornithopter-flight', TAKEOFF_DURATION, LANDING_START),
    landing: animationSegment(source, 'ornithopter-landing', LANDING_START, source.duration),
  };
}

// The source animation starts and ends in its landed pose. Measure that pose,
// center the fuselage, and put its lowest point at the vehicle origin.
export function normalizeOrnithopterModel(source, animations) {
  if (!animations?.length) throw new Error('Ornithopter model has no animation clip');
  const model = new THREE.Group();
  model.name = 'ornithopter-gltf';
  model.add(source);
  const mixer = new THREE.AnimationMixer(model);
  const landedAction = mixer.clipAction(animations[0]);
  landedAction.play();
  mixer.setTime(0);
  landedAction.paused = true;

  let bounds = measureBounds(model);
  const initialSize = bounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(initialSize.x) || initialSize.x <= 0) {
    throw new Error('Ornithopter model has no measurable fuselage length');
  }
  model.scale.setScalar(ORNITHOPTER_LENGTH / initialSize.x);
  bounds = measureBounds(model);
  const center = bounds.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -bounds.min.y, -center.z);
  bounds = measureBounds(model);

  return {
    model,
    animations: animationSegments(animations),
    localBounds: bounds,
    sourceDuration: animations[0].duration,
  };
}

export async function loadOrnithopterModel(url = ORNITHOPTER_MODEL_URL) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return normalizeOrnithopterModel(gltf.scene, gltf.animations);
}

export function flightControlsFromKeys(keys) {
  const has = (...codes) => codes.some((code) => keys.has(code));
  return {
    forward: has('KeyW', 'ArrowUp'),
    back: has('KeyS', 'ArrowDown'),
    left: has('KeyA', 'ArrowLeft'),
    right: has('KeyD', 'ArrowRight'),
    up: has('Space'),
    down: has('ShiftLeft', 'ShiftRight'),
  };
}

export class OrnithopterVehicle {
  constructor(asset, {
    site = ORNITHOPTER_SITE,
    heightAt: sampleHeight = heightAt,
    playArea = PLAY_AREA,
  } = {}) {
    if (!asset?.model || !asset?.animations) throw new Error('A loaded ornithopter model is required');
    this.site = site;
    this.heightAt = sampleHeight;
    this.playArea = playArea;
    this.localBounds = asset.localBounds.clone();
    this.group = new THREE.Group();
    this.group.name = 'ornithopter';
    this.group.rotation.order = 'YXZ';
    this.group.userData.vehicle = 'ornithopter';
    this.model = cloneSkinned(asset.model);
    this.model.name = 'ornithopter-model';
    this.model.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
      if (object.isSkinnedMesh) object.frustumCulled = false;
    });
    this.group.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const [name, clip] of Object.entries(asset.animations)) {
      this.actions[name] = this.mixer.clipAction(clip);
    }
    this.position = this.group.position;
    this.velocity = new THREE.Vector3();
    this.collider = {};
    this.reset();
  }

  reset() {
    this.mode = 'parked';
    this.elapsed = 0;
    this.flightTime = 0;
    this.yaw = this.site.yaw ?? 0;
    this.pitch = 0;
    this.roll = 0;
    this.velocity.set(0, 0, 0);
    this.position.set(
      this.site.x,
      this.heightAt(this.site.x, this.site.z),
      this.site.z,
    );
    this.playAction('takeoff', THREE.LoopOnce);
    this.mixer.update(0);
    this.actions.takeoff.paused = true;
    this.syncTransform();
    this.updateCollider();
  }

  playAction(name, loop) {
    for (const action of Object.values(this.actions)) action.stop();
    const action = this.actions[name];
    if (!action) throw new Error(`Missing ornithopter animation: ${name}`);
    action.reset();
    action.paused = false;
    action.setLoop(loop, loop === THREE.LoopOnce ? 1 : Infinity);
    action.clampWhenFinished = loop === THREE.LoopOnce;
    action.play();
    return action;
  }

  syncTransform() {
    this.group.rotation.set(this.roll, this.yaw, this.pitch);
    this.group.updateMatrixWorld(true);
  }

  forwardVector(target = new THREE.Vector3()) {
    // The supplied fuselage points along local +X.
    return target.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  altitudeAboveGround() {
    return this.position.y - this.heightAt(this.position.x, this.position.z);
  }

  updateCollider() {
    const { min, max } = this.localBounds;
    const corners = [
      [min.x, min.y, min.z], [max.x, min.y, min.z],
      [max.x, max.y, min.z], [min.x, max.y, min.z],
      [min.x, min.y, max.z], [max.x, min.y, max.z],
      [max.x, max.y, max.z], [min.x, max.y, max.z],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(this.group.matrixWorld));
    const box = new THREE.Box3().setFromPoints(corners);
    Object.assign(this.collider, {
      minX: box.min.x,
      maxX: box.max.x,
      minY: box.min.y,
      maxY: box.max.y,
      minZ: box.min.z,
      maxZ: box.max.z,
    });
  }

  enter() {
    if (this.mode !== 'parked') return false;
    this.mode = 'takeoff';
    this.elapsed = 0;
    this.takeoffGround = this.position.y;
    this.velocity.set(0, 0, 0);
    this.playAction('takeoff', THREE.LoopOnce);
    return true;
  }

  requestLanding() {
    if (this.mode !== 'flying') return false;
    this.mode = 'landing';
    this.elapsed = 0;
    this.landingFromY = this.position.y;
    this.landingGround = this.heightAt(this.position.x, this.position.z);
    this.velocity.set(0, 0, 0);
    this.playAction('landing', THREE.LoopOnce);
    return true;
  }

  updateFlight(dt, controls) {
    const turn = Number(Boolean(controls.left)) - Number(Boolean(controls.right));
    const forwardInput = Number(Boolean(controls.forward)) - Number(Boolean(controls.back));
    const verticalInput = Number(Boolean(controls.up)) - Number(Boolean(controls.down));
    this.yaw += turn * TURN_SPEED * dt;

    const forward = this.forwardVector();
    const targetVelocity = forward.multiplyScalar(forwardInput * FLIGHT_SPEED);
    targetVelocity.y = verticalInput >= 0
      ? verticalInput * CLIMB_SPEED
      : verticalInput * DESCENT_SPEED;
    const response = 1 - Math.exp(-dt * 3);
    this.velocity.lerp(targetVelocity, response);
    this.position.addScaledVector(this.velocity, dt);

    const ground = this.heightAt(this.position.x, this.position.z);
    if (this.position.y > ground + MAX_ALTITUDE) {
      this.position.y = ground + MAX_ALTITUDE;
      this.velocity.y = Math.min(0, this.velocity.y);
    }
    this.position.x = THREE.MathUtils.clamp(this.position.x, -this.playArea, this.playArea);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -this.playArea, this.playArea);

    const attitudeResponse = 1 - Math.exp(-dt * 4);
    const targetPitch = THREE.MathUtils.clamp(this.velocity.y / CLIMB_SPEED, -1, 1) * 0.22
      + forwardInput * 0.04;
    this.pitch += (targetPitch - this.pitch) * attitudeResponse;
    this.roll += (-turn * 0.22 - this.roll) * attitudeResponse;
  }

  update(dt, controls = {}) {
    if (this.mode === 'parked') return null;
    dt = Math.max(0, dt);
    this.mixer.update(dt);

    if (this.mode === 'takeoff') {
      this.elapsed += dt;
      const progress = clamp01(this.elapsed / TAKEOFF_DURATION);
      this.position.y = this.takeoffGround + TAKEOFF_ALTITUDE * smoothStep(progress);
      this.pitch = Math.sin(progress * Math.PI) * 0.08;
      this.syncTransform();
      if (progress >= 1) {
        this.mode = 'flying';
        this.flightTime = 0;
        this.pitch = 0;
        this.velocity.set(0, 1.5, 0);
        this.playAction('flight', THREE.LoopRepeat);
        this.syncTransform();
        return 'took-off';
      }
      return null;
    }

    if (this.mode === 'flying') {
      this.flightTime += dt;
      this.updateFlight(dt, controls);
      this.syncTransform();
      if (this.flightTime > 1 && this.altitudeAboveGround() <= LANDING_TRIGGER_HEIGHT) {
        this.requestLanding();
        return 'landing';
      }
      return null;
    }

    this.elapsed += dt;
    const progress = clamp01(this.elapsed / this.actions.landing.getClip().duration);
    this.position.y = THREE.MathUtils.lerp(
      this.landingFromY, this.landingGround, smoothStep(progress),
    );
    this.pitch *= 1 - smoothStep(progress);
    this.roll *= 1 - smoothStep(progress);
    this.syncTransform();
    if (progress < 1) return null;

    this.mode = 'parked';
    this.position.y = this.landingGround;
    this.velocity.set(0, 0, 0);
    this.pitch = 0;
    this.roll = 0;
    this.playAction('takeoff', THREE.LoopOnce);
    this.mixer.update(0);
    this.actions.takeoff.paused = true;
    this.syncTransform();
    this.updateCollider();
    return 'landed';
  }
}
