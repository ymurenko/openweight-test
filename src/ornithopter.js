import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, PLAY_AREA } from './terrain.js';
import { ORNITHOPTER_SITE } from './sites.js';

export { ORNITHOPTER_SITE } from './sites.js';

export const ORNITHOPTER_MODEL_URL = '/assets/ornithopter/scene.gltf';
export const ORNITHOPTER_LENGTH = 30;
export const ORNITHOPTER_ENTER_RADIUS = 12;
export const START_DURATION = 11;
export const LIFTOFF_DURATION = 5;
export const FLYING_DURATION = 2;
export const TOUCHDOWN_DURATION = 10;
export const POWERDOWN_START = START_DURATION + LIFTOFF_DURATION
  + FLYING_DURATION + TOUCHDOWN_DURATION;
export const TAKEOFF_ALTITUDE = 8;
export const LANDING_PROMPT_HEIGHT = 3;

export const FLIGHT_SPEED = 36;
const TURN_SPEED = 1.25;
const CLIMB_SPEED = 12;
const DESCENT_SPEED = 10;
const MAX_ALTITUDE = 140;
const MIN_FLIGHT_HEIGHT = 0.25;
const STAGE_EPSILON = 1e-9;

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

function measureWingPivot(model) {
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (object.isSkinnedMesh) object.skeleton.update();
  });
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  const expand = (object) => {
    const positions = object.geometry?.attributes?.position;
    if (!positions) return;
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index);
      if (object.isSkinnedMesh) object.applyBoneTransform(index, point);
      point.applyMatrix4(object.matrixWorld);
      box.expandByPoint(point);
    }
  };

  // Rotor holders mark the wing hubs without including the long trailing blades.
  model.traverse((object) => {
    if (object.isMesh && /rotor_holder/i.test(object.name)) expand(object);
  });
  // Small synthetic models may only provide the wing material, not hub names.
  if (box.isEmpty()) {
    model.traverse((object) => {
      if (object.isMesh && hasMaterial(object, 'BLADES')) expand(object);
    });
  }
  return box.isEmpty() ? new THREE.Vector3(0, 3, 0) : box.getCenter(new THREE.Vector3());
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
  if (source.duration <= POWERDOWN_START) {
    throw new Error('Ornithopter animation is shorter than the power-down stage');
  }
  return {
    start: animationSegment(source, 'ornithopter-start', 0, START_DURATION),
    liftoff: animationSegment(
      source, 'ornithopter-liftoff', START_DURATION, START_DURATION + LIFTOFF_DURATION,
    ),
    flying: animationSegment(
      source, 'ornithopter-flying', START_DURATION + LIFTOFF_DURATION, POWERDOWN_START - TOUCHDOWN_DURATION,
    ),
    touchdown: animationSegment(
      source, 'ornithopter-touchdown', POWERDOWN_START - TOUCHDOWN_DURATION, POWERDOWN_START,
    ),
    powerdown: animationSegment(source, 'ornithopter-powerdown', POWERDOWN_START, source.duration),
  };
}

function convexHull2D(points) {
  const sorted = points
    .map((point) => ({ x: point.x, z: point.z }))
    .sort((a, b) => a.x - b.x || a.z - b.z);
  const cross = (origin, a, b) => (a.x - origin.x) * (b.z - origin.z)
    - (a.z - origin.z) * (b.x - origin.x);
  const build = (sequence) => {
    const hull = [];
    for (const point of sequence) {
      while (hull.length >= 2
        && cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0) {
        hull.pop();
      }
      hull.push(point);
    }
    return hull;
  };
  const lower = build(sorted);
  const upper = build([...sorted].reverse());
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function hasMaterial(object, name) {
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  return materials.some((material) => material?.name === name);
}

// The supplied model keeps its wings in BLADES meshes and its body in
// MAIN.001 meshes. Build a small convex hull from the skinned body pose at
// rest; this follows the fuselage without colliding with the moving wings.
function createFuselageHull(model) {
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (object.isSkinnedMesh) object.skeleton.update();
  });
  const points = [];
  const seen = new Set();
  const point = new THREE.Vector3();
  model.traverse((object) => {
    if (!object.isMesh || !hasMaterial(object, 'MAIN.001')) return;
    const positions = object.geometry?.attributes?.position;
    if (!positions) return;
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index);
      if (object.isSkinnedMesh) object.applyBoneTransform(index, point);
      point.applyMatrix4(object.matrixWorld);
      const key = `${Math.round(point.x * 10000)},${Math.round(point.y * 10000)},${Math.round(point.z * 10000)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      points.push(point.clone());
    }
  });
  if (points.length < 4) throw new Error('Ornithopter fuselage meshes were not found');

  const geometry = new ConvexGeometry(points);
  const positions = geometry.getAttribute('position');
  const hullPoints = [];
  for (let index = 0; index < positions.count; index += 1) {
    hullPoints.push(new THREE.Vector3().fromBufferAttribute(positions, index));
  }
  const solidPolygon = convexHull2D(hullPoints);
  geometry.computeBoundingBox();
  const hull = {
    triangles: Array.from(positions.array),
    solidPolygon,
    bounds: geometry.boundingBox.clone(),
  };
  geometry.dispose();
  if (!hull.triangles.length || solidPolygon.length < 3) {
    throw new Error('Ornithopter fuselage hull could not be constructed');
  }
  return hull;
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

  const landedCameraPivot = measureWingPivot(model);
  const fuselageHull = createFuselageHull(model);
  // Sample the wing hubs in the flying pose, then restore the landed pose for
  // normalization, collision generation, and the parked vehicle.
  landedAction.reset();
  landedAction.play();
  mixer.setTime(START_DURATION + LIFTOFF_DURATION);
  const flyingCameraPivot = measureWingPivot(model);
  landedAction.reset();
  landedAction.play();
  mixer.setTime(0);
  landedAction.paused = true;

  return {
    model,
    animations: animationSegments(animations),
    localBounds: bounds,
    fuselageHull,
    cameraPivots: {
      landed: landedCameraPivot,
      flying: flyingCameraPivot,
    },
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
    if (!asset?.model || !asset?.animations || !asset?.fuselageHull) {
      throw new Error('A loaded ornithopter model and fuselage hull are required');
    }
    this.site = site;
    this.heightAt = sampleHeight;
    this.playArea = playArea;
    this.fuselageHull = asset.fuselageHull;
    this.cameraPivots = {
      landed: asset.cameraPivots?.landed?.clone() ?? new THREE.Vector3(0, 3, 0),
      flying: asset.cameraPivots?.flying?.clone() ?? new THREE.Vector3(0, 3, 0),
    };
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
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material?.name !== 'MAIN.001') continue;
        // Alpha blending lets wind particles show through the fuselage. Use
        // opaque alpha cutout instead so the body writes depth before they render.
        material.transparent = false;
        material.depthWrite = true;
        material.depthTest = true;
        material.alphaTest = 0.5;
        material.needsUpdate = true;
      }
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
    this.playAction('start', THREE.LoopOnce);
    this.mixer.update(0);
    this.actions.start.paused = true;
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

  cameraTarget(target = new THREE.Vector3()) {
    target.copy(this.cameraPivots.landed);
    if (this.mode === 'flying') {
      target.copy(this.cameraPivots.flying);
    } else if (this.mode === 'liftoff') {
      const progress = smoothStep(this.elapsed / LIFTOFF_DURATION);
      target.lerp(this.cameraPivots.flying, progress);
    } else if (this.mode === 'touchdown') {
      const progress = smoothStep(this.elapsed / this.actions.touchdown.getClip().duration);
      target.lerp(this.cameraPivots.landed, progress);
    }
    this.group.updateMatrixWorld(true);
    return target.applyMatrix4(this.group.matrixWorld);
  }

  altitudeAboveGround() {
    return this.position.y - this.heightAt(this.position.x, this.position.z);
  }

  canRequestLanding() {
    return this.mode === 'flying' && this.altitudeAboveGround() <= LANDING_PROMPT_HEIGHT;
  }

  updateCollider() {
    const matrix = this.group.matrixWorld;
    const box = new THREE.Box3();
    const triangles = new Array(this.fuselageHull.triangles.length);
    const point = new THREE.Vector3();
    for (let index = 0; index < triangles.length / 3; index += 1) {
      point.set(
        this.fuselageHull.triangles[index * 3],
        this.fuselageHull.triangles[index * 3 + 1],
        this.fuselageHull.triangles[index * 3 + 2],
      ).applyMatrix4(matrix);
      box.expandByPoint(point);
      triangles[index * 3] = point.x;
      triangles[index * 3 + 1] = point.y;
      triangles[index * 3 + 2] = point.z;
    }
    const solidPolygon = this.fuselageHull.solidPolygon.map(({ x, z }) => {
      point.set(x, 0, z).applyMatrix4(matrix);
      return { x: point.x, z: point.z };
    });
    Object.assign(this.collider, {
      minX: box.min.x,
      maxX: box.max.x,
      // The body is above the walker's head, while the origin is at the
      // landed aircraft's ground contact. Keep that lower bound so the
      // fuselage side hull still blocks walking without adding wing colliders.
      minY: Math.min(box.min.y, this.position.y),
      maxY: box.max.y,
      minZ: box.min.z,
      maxZ: box.max.z,
      solid: true,
      solidPolygon,
      triangles,
    });
  }

  enter() {
    if (this.mode !== 'parked') return false;
    this.mode = 'starting';
    this.elapsed = 0;
    this.takeoffGround = this.position.y;
    this.velocity.set(0, 0, 0);
    this.playAction('start', THREE.LoopOnce);
    return true;
  }

  requestLanding() {
    if (!this.canRequestLanding()) return false;
    this.mode = 'touchdown';
    this.elapsed = 0;
    this.landingFromY = this.position.y;
    this.landingGround = this.heightAt(this.position.x, this.position.z);
    this.velocity.set(0, 0, 0);
    this.playAction('touchdown', THREE.LoopOnce);
    return true;
  }

  updateFlight(dt, controls) {
    const turn = Number(Boolean(controls.left)) - Number(Boolean(controls.right));
    const forwardInput = Number(Boolean(controls.forward)) - Number(Boolean(controls.back));
    const verticalInput = Number(Boolean(controls.up)) - Number(Boolean(controls.down));
    this.yaw += turn * TURN_SPEED * dt;

    const forward = this.forwardVector();
    // Nose-up climb trades airspeed for altitude. A nose-down descent trades
    // more strongly for airspeed so descending accelerates decisively; the
    // smoothed attitude prevents abrupt speed changes when input begins or ends.
    const airspeedFactor = this.pitch < 0
      ? THREE.MathUtils.clamp(1 - this.pitch * 1.8, 1, 1.6)
      : THREE.MathUtils.clamp(1 - this.pitch * 0.9, 0.75, 1);
    const targetVelocity = forward.multiplyScalar(
      forwardInput * FLIGHT_SPEED * airspeedFactor,
    );
    targetVelocity.y = verticalInput >= 0
      ? verticalInput * CLIMB_SPEED
      : verticalInput * DESCENT_SPEED;
    const responseRate = verticalInput < 0 ? 4.5 : 3;
    const response = 1 - Math.exp(-dt * responseRate);
    this.velocity.lerp(targetVelocity, response);
    this.position.addScaledVector(this.velocity, dt);

    const ground = this.heightAt(this.position.x, this.position.z);
    if (this.position.y > ground + MAX_ALTITUDE) {
      this.position.y = ground + MAX_ALTITUDE;
      this.velocity.y = Math.min(0, this.velocity.y);
    }
    if (this.position.y < ground + MIN_FLIGHT_HEIGHT) {
      this.position.y = ground + MIN_FLIGHT_HEIGHT;
      this.velocity.y = Math.max(0, this.velocity.y);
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

    if (this.mode === 'starting') {
      this.elapsed += dt;
      this.position.y = this.takeoffGround;
      this.syncTransform();
      if (this.elapsed < START_DURATION - STAGE_EPSILON) return null;
      this.mode = 'liftoff';
      this.elapsed = 0;
      this.playAction('liftoff', THREE.LoopOnce);
      return 'liftoff';
    }

    if (this.mode === 'liftoff') {
      this.elapsed += dt;
      const progress = clamp01(this.elapsed / LIFTOFF_DURATION);
      this.position.y = this.takeoffGround + TAKEOFF_ALTITUDE * smoothStep(progress);
      this.pitch = Math.sin(progress * Math.PI) * 0.08;
      this.syncTransform();
      if (progress < 1 - STAGE_EPSILON) return null;
      this.mode = 'flying';
      this.flightTime = 0;
      this.pitch = 0;
      this.velocity.set(0, 1.5, 0);
      this.playAction('flying', THREE.LoopRepeat);
      this.syncTransform();
      return 'took-off';
    }

    if (this.mode === 'flying') {
      this.flightTime += dt;
      this.updateFlight(dt, controls);
      this.syncTransform();
      return null;
    }

    if (this.mode === 'touchdown') {
      this.elapsed += dt;
      const progress = clamp01(this.elapsed / this.actions.touchdown.getClip().duration);
      this.position.y = THREE.MathUtils.lerp(
        this.landingFromY, this.landingGround, smoothStep(progress),
      );
      this.pitch *= 1 - smoothStep(progress);
      this.roll *= 1 - smoothStep(progress);
      this.syncTransform();
      if (progress < 1 - STAGE_EPSILON) return null;
      this.mode = 'powerdown';
      this.elapsed = 0;
      this.position.y = this.landingGround;
      this.velocity.set(0, 0, 0);
      this.pitch = 0;
      this.roll = 0;
      this.playAction('powerdown', THREE.LoopOnce);
      this.syncTransform();
      this.updateCollider();
      return 'landed';
    }

    this.elapsed += dt;
    const progress = clamp01(this.elapsed / this.actions.powerdown.getClip().duration);
    this.syncTransform();
    if (progress < 1 - STAGE_EPSILON) return null;
    this.mode = 'parked';
    this.playAction('start', THREE.LoopOnce);
    this.mixer.update(0);
    this.actions.start.paused = true;
    this.syncTransform();
    this.updateCollider();
    return 'ready';
  }
}
