import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, PLAY_AREA } from './terrain.js';
import { ORNITHOPTER_SITE } from './sites.js';
import { colliderSurfaceAt } from './game-logic.js';
import {
  FLIGHT_CRUISE_SPEED,
  FLIGHT_RECOVERY_BRAKE_ACCELERATION,
  integrateFlightDynamics,
} from './flight-dynamics.js';

export { ORNITHOPTER_SITE } from './sites.js';

export const ORNITHOPTER_MODEL_URL = '/assets/ornithopter/scene.gltf';
export const ORNITHOPTER_LENGTH = 30;
export const ORNITHOPTER_ENTER_RADIUS = 12;
export const START_DURATION = 11;
export const LIFTOFF_DURATION = 5;
export const FLYING_DURATION = 2;
export const FLIGHT_AUDIO_DURATION = 6;
export const FLIGHT_ANIMATION_REPETITIONS = FLIGHT_AUDIO_DURATION / FLYING_DURATION;
export const TOUCHDOWN_DURATION = 10;
export const POWERDOWN_START = START_DURATION + LIFTOFF_DURATION
  + FLYING_DURATION + TOUCHDOWN_DURATION;
export const TAKEOFF_ALTITUDE = 8;
export const LANDING_PROMPT_HEIGHT = 3;
export const ORNITHOPTER_DUST_HEIGHT = 8;
export const ORNITHOPTER_CAMERA_DISTANCE = 24;
export const ORNITHOPTER_CAMERA_MIN_DISTANCE = 10;
export const ORNITHOPTER_CAMERA_MAX_DISTANCE = 60;
export const ORNITHOPTER_EMISSIVE_BOOST = 0.25;

export function adjustOrnithopterCameraDistance(current, wheelDelta) {
  const safeCurrent = Number.isFinite(current) ? current : ORNITHOPTER_CAMERA_DISTANCE;
  const safeDelta = Number.isFinite(wheelDelta) ? THREE.MathUtils.clamp(wheelDelta, -2000, 2000) : 0;
  return THREE.MathUtils.clamp(
    safeCurrent * Math.exp(safeDelta * 0.001),
    ORNITHOPTER_CAMERA_MIN_DISTANCE,
    ORNITHOPTER_CAMERA_MAX_DISTANCE,
  );
}

export const FLIGHT_SPEED = FLIGHT_CRUISE_SPEED;
const DIVE_RECOVERY_END_SPEED = 35;
const DIVE_RECOVERY_DURATION = 5;
const MAX_ALTITUDE = 140;
const FLIGHT_MAX_SUBSTEP = 1 / 120;
const FLIGHT_MAX_TRAVEL = 0.35;
const LANDING_MAX_HORIZONTAL_SPEED = 6;
const LANDING_MAX_VERTICAL_SPEED = 5;
const LANDING_BRAKE_ACCELERATION = 8;
const LANDING_ASSIST_HEIGHT = 8;
const MIN_FLIGHT_HEIGHT = 0.25;
const STAGE_EPSILON = 1e-9;
const COLLISION_EPSILON = 0.002;
export const MAX_LANDING_TILT = THREE.MathUtils.degToRad(10);
const LEG_GROUND_ALLOWANCE = 0.35;
const WING_GROUND_CLEARANCE = 0.08;
const TERRAIN_SAMPLE_DISTANCE = 8;

function smoothStep(value) {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

// Estimate the terrain plane in the aircraft's own forward/right axes. The
// vehicle uses rotation.z for nose pitch and rotation.x for roll, so these
// signs align local +X with rising forward terrain and local +Z with rising
// right-hand terrain.
function terrainAlignment(sampleHeight, x, z, yaw) {
  const forwardX = Math.cos(yaw);
  const forwardZ = -Math.sin(yaw);
  const rightX = Math.sin(yaw);
  const rightZ = Math.cos(yaw);
  const distance = TERRAIN_SAMPLE_DISTANCE;
  const forward = (sampleHeight(
    x + forwardX * distance, z + forwardZ * distance,
  ) - sampleHeight(x - forwardX * distance, z - forwardZ * distance))
    / (distance * 2);
  const right = (sampleHeight(
    x + rightX * distance, z + rightZ * distance,
  ) - sampleHeight(x - rightX * distance, z - rightZ * distance))
    / (distance * 2);
  return {
    // Exact local-up alignment for the YXZ Euler convention, including
    // combined forward and side slopes.
    pitch: Math.asin(forward / Math.sqrt(1 + forward * forward + right * right)),
    roll: -Math.atan(right),
    tilt: Math.atan(Math.hypot(forward, right)),
    support: sampleHeight(x, z),
  };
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

// Measure two boxes in aircraft-local space. Splitting at the wing hub keeps
// the long deployed blades from producing one box across the empty fuselage.
// The inverse matrix is used by a vehicle whose group is already transformed.
function measureWingBoxes(model, splitZ = 0, inverseMatrix = null) {
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (object.isSkinnedMesh) object.skeleton.update();
  });
  const boxes = [new THREE.Box3(), new THREE.Box3()];
  const point = new THREE.Vector3();
  model.traverse((object) => {
    if (!object.isMesh || !hasMaterial(object, 'BLADES')) return;
    const positions = object.geometry?.attributes?.position;
    if (!positions) return;
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index);
      if (object.isSkinnedMesh) object.applyBoneTransform(index, point);
      point.applyMatrix4(object.matrixWorld);
      if (inverseMatrix) point.applyMatrix4(inverseMatrix);
      boxes[point.z >= splitZ ? 1 : 0].expandByPoint(point);
    }
  });
  boxes.forEach((box, side) => {
    // A simple centered wing mesh has vertices only at its two tips. Include
    // the hub plane so each half remains a volume rather than a flat plane.
    if (!box.isEmpty() && side === 0) box.max.z = Math.max(box.max.z, splitZ);
    if (!box.isEmpty() && side === 1) box.min.z = Math.min(box.min.z, splitZ);
    box.side = side;
  });
  return boxes.filter((box) => !box.isEmpty());
}

function measureBodyBounds(model) {
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (object.isSkinnedMesh) object.skeleton.update();
  });
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  model.traverse((object) => {
    if (!object.isMesh || hasMaterial(object, 'BLADES')) return;
    const positions = object.geometry?.attributes?.position;
    if (!positions) return;
    for (let index = 0; index < positions.count; index += 1) {
      point.fromBufferAttribute(positions, index);
      if (object.isSkinnedMesh) object.applyBoneTransform(index, point);
      point.applyMatrix4(object.matrixWorld);
      bounds.expandByPoint(point);
    }
  });
  return bounds;
}

function cloneBox(box) {
  const clone = box.clone();
  clone.side = box.side;
  return clone;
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

// A six-second flight sound contains three passes of the two-second flight
// animation. Concatenate the passes into one clip; motion can adjust the wing
// animation independently without changing the sound's playback rate.
function repeatAnimationClip(source, repetitions) {
  const duration = source.duration;
  const tracks = source.tracks.map((track) => {
    const valueSize = track.getValueSize();
    const interpolant = track.createInterpolant();
    const times = [];
    const values = [];
    const segmentTimes = [0];
    for (const time of track.times) {
      if (time > 0 && time < duration) segmentTimes.push(time);
    }
    segmentTimes.push(duration);
    const joinEpsilon = Math.min(0.0001, duration * 0.000001);
    for (let repetition = 0; repetition < repetitions; repetition += 1) {
      const offset = repetition * duration + (repetition > 0 ? joinEpsilon : 0);
      for (const time of segmentTimes) {
        const sample = interpolant.evaluate(time);
        // Keep the old pass's end key and the new pass's start key separate.
        // A microsecond join avoids duplicate times (and zero-length intervals)
        // while preserving the original motion within each pass.
        const joinedTime = time === duration
          ? (repetition + 1) * duration
          : offset + time;
        times.push(joinedTime);
        for (let component = 0; component < valueSize; component += 1) {
          values.push(sample[component]);
        }
      }
    }
    const segmentTrack = track.clone();
    segmentTrack.times = new track.times.constructor(times);
    segmentTrack.values = new track.values.constructor(values);
    return segmentTrack;
  });
  return new THREE.AnimationClip(`${source.name}-${repetitions}x`, duration * repetitions, tracks);
}

// The source clip includes translation of the skeleton root during takeoff and
// touchdown. The vehicle origin already owns that translation, so keeping both
// makes the visual model drift relative to its rigid collision hull. Preserve every
// track (including its timing), but hold skeleton-root positions at their landed
// values; wing and leg articulation remains animated.
function withoutRootMotion(animations, source) {
  const animatedBones = new Set();
  for (const clip of animations) {
    for (const track of clip.tracks) {
      const parsed = THREE.PropertyBinding.parseTrackName(track.name);
      if (parsed.propertyName === 'position') animatedBones.add(parsed.nodeName);
    }
  }
  const rootBones = [];
  source.traverse((object) => {
    if (!object.isBone || !animatedBones.has(object.name)) return;
    let parent = object.parent;
    let hasAnimatedBoneAncestor = false;
    while (parent) {
      if (parent.isBone && animatedBones.has(parent.name)) {
        hasAnimatedBoneAncestor = true;
        break;
      }
      parent = parent.parent;
    }
    // Some exporters insert an unanimated _rootJoint bone above the actual
    // vehicle root. Use the highest animated bone, not merely the first bone.
    if (!hasAnimatedBoneAncestor) rootBones.push(object);
  });
  if (!rootBones.length) return animations;

  const rootPositions = new Map();
  for (const root of rootBones) {
    let position = root.position.clone();
    for (const clip of animations) {
      const track = clip.tracks.find((candidate) => (
        candidate.name === `${root.name}.position`
      ));
      if (track && track.values.length >= 3) {
        position.fromArray(track.values, 0);
        break;
      }
    }
    root.position.copy(position);
    rootPositions.set(root.name, position);
  }

  return animations.map((clip) => {
    const tracks = clip.tracks.map((track) => {
      const parsed = THREE.PropertyBinding.parseTrackName(track.name);
      const position = rootPositions.get(parsed.nodeName);
      if (parsed.propertyName !== 'position' || !position) return track;
      const values = new track.values.constructor(track.values.length);
      for (let index = 0; index < track.times.length; index += 1) {
        values[index * 3] = position.x;
        values[index * 3 + 1] = position.y;
        values[index * 3 + 2] = position.z;
      }
      const constantTrack = track.clone();
      constantTrack.values = values;
      return constantTrack;
    });
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  });
}

function animationSegments(animations) {
  if (!animations?.length) throw new Error('Ornithopter model has no animation clip');
  const source = animations[0];
  if (source.duration <= POWERDOWN_START) {
    throw new Error('Ornithopter animation is shorter than the power-down stage');
  }
  const flying = animationSegment(
    source, 'ornithopter-flying', START_DURATION + LIFTOFF_DURATION, POWERDOWN_START - TOUCHDOWN_DURATION,
  );
  return {
    start: animationSegment(source, 'ornithopter-start', 0, START_DURATION),
    liftoff: animationSegment(
      source, 'ornithopter-liftoff', START_DURATION, START_DURATION + LIFTOFF_DURATION,
    ),
    flying: repeatAnimationClip(flying, FLIGHT_ANIMATION_REPETITIONS),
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

function makeBoxCollider(box, matrix, kind, side = 0) {
  const corners = [
    [box.min.x, box.min.y, box.min.z], [box.max.x, box.min.y, box.min.z],
    [box.max.x, box.max.y, box.min.z], [box.min.x, box.max.y, box.min.z],
    [box.min.x, box.min.y, box.max.z], [box.max.x, box.min.y, box.max.z],
    [box.max.x, box.max.y, box.max.z], [box.min.x, box.max.y, box.max.z],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(matrix));
  const faces = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2],
    [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5],
  ];
  const triangles = [];
  const collisionPoints = [];
  for (const face of faces) {
    for (const corner of face) {
      const point = corners[corner];
      triangles.push(point.x, point.y, point.z);
    }
    // Face samples catch a dune or rock crossing the middle of a large wing
    // box even when all eight corners happen to be above the surface. Use
    // barycentric samples: a rectangular u/v grid would include points outside
    // the triangle at (u=1, v=1).
    for (const [u, v] of [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.5, 0.5], [0, 1]]) {
      const point = corners[face[0]].clone()
        .addScaledVector(corners[face[1]].clone().sub(corners[face[0]]), u)
        .addScaledVector(corners[face[2]].clone().sub(corners[face[0]]), v);
      collisionPoints.push(point);
    }
  }
  const bounds = new THREE.Box3().setFromPoints(corners);
  return {
    minX: bounds.min.x,
    maxX: bounds.max.x,
    minY: bounds.min.y,
    maxY: bounds.max.y,
    minZ: bounds.min.z,
    maxZ: bounds.max.z,
    collisionMinY: bounds.min.y,
    solid: true,
    solidPolygon: convexHull2D(corners),
    triangles,
    collisionPoints,
    kind,
    side,
  };
}

function transformFuselageCollider(hull, matrix) {
  const bounds = new THREE.Box3();
  const triangles = new Array(hull.triangles.length);
  const collisionPoints = [];
  const transformedPoints = [];
  const point = new THREE.Vector3();
  for (let index = 0; index < triangles.length / 9; index += 1) {
    const trianglePoints = [];
    for (let corner = 0; corner < 3; corner += 1) {
      const vertex = index * 3 + corner;
      point.set(
        hull.triangles[vertex * 3],
        hull.triangles[vertex * 3 + 1],
        hull.triangles[vertex * 3 + 2],
      ).applyMatrix4(matrix);
      bounds.expandByPoint(point);
      triangles[vertex * 3] = point.x;
      triangles[vertex * 3 + 1] = point.y;
      triangles[vertex * 3 + 2] = point.z;
      transformedPoints.push(point.clone());
      trianglePoints.push(point.clone());
    }
    collisionPoints.push(trianglePoints[0]);
    collisionPoints.push(new THREE.Vector3().add(trianglePoints[0]).add(trianglePoints[1]).add(trianglePoints[2]).multiplyScalar(1 / 3));
  }
  // Project the transformed vertices, not a synthetic y=0 copy. Pitch and
  // roll make the latter produce an inaccurate player-side outline.
  const solidPolygon = convexHull2D(transformedPoints);
  return {
    minX: bounds.min.x,
    maxX: bounds.max.x,
    minY: bounds.min.y,
    maxY: bounds.max.y,
    minZ: bounds.min.z,
    maxZ: bounds.max.z,
    collisionMinY: bounds.min.y,
    solid: true,
    solidPolygon,
    triangles,
    collisionPoints,
    kind: 'fuselage',
  };
}

const hitBox = new THREE.Box3();
const hitTriangle = new THREE.Triangle();
const hitA = new THREE.Vector3();
const hitB = new THREE.Vector3();
const hitC = new THREE.Vector3();

function boundsOverlap(first, second) {
  return first.minX < second.maxX - COLLISION_EPSILON
    && first.maxX > second.minX + COLLISION_EPSILON
    && first.minY < second.maxY - COLLISION_EPSILON
    && first.maxY > second.minY + COLLISION_EPSILON
    && first.minZ < second.maxZ - COLLISION_EPSILON
    && first.maxZ > second.minZ + COLLISION_EPSILON;
}

function boundsInside(inner, outer) {
  return inner.minX >= outer.minX - COLLISION_EPSILON
    && inner.maxX <= outer.maxX + COLLISION_EPSILON
    && inner.minY >= outer.minY - COLLISION_EPSILON
    && inner.maxY <= outer.maxY + COLLISION_EPSILON
    && inner.minZ >= outer.minZ - COLLISION_EPSILON
    && inner.maxZ <= outer.maxZ + COLLISION_EPSILON;
}

// Separating-axis test for two triangles. The in-plane edge axes are needed
// for coplanar triangles; the remaining axes handle arbitrary 3D orientation.
function trianglesIntersect(first, firstOffset, second, secondOffset) {
  const vertices = [
    [first[firstOffset], first[firstOffset + 1], first[firstOffset + 2]],
    [first[firstOffset + 3], first[firstOffset + 4], first[firstOffset + 5]],
    [first[firstOffset + 6], first[firstOffset + 7], first[firstOffset + 8]],
    [second[secondOffset], second[secondOffset + 1], second[secondOffset + 2]],
    [second[secondOffset + 3], second[secondOffset + 4], second[secondOffset + 5]],
    [second[secondOffset + 6], second[secondOffset + 7], second[secondOffset + 8]],
  ];
  const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const edgesA = [subtract(vertices[1], vertices[0]), subtract(vertices[2], vertices[1]), subtract(vertices[0], vertices[2])];
  const edgesB = [subtract(vertices[4], vertices[3]), subtract(vertices[5], vertices[4]), subtract(vertices[3], vertices[5])];
  const normalA = cross(edgesA[0], subtract(vertices[2], vertices[0]));
  const normalB = cross(edgesB[0], subtract(vertices[5], vertices[3]));
  const axes = [];
  const addAxis = (axis) => {
    if (axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2] > 1e-18) axes.push(axis);
  };
  addAxis(normalA);
  addAxis(normalB);
  for (const edge of edgesA) {
    addAxis(cross(normalA, edge));
    for (const other of edgesB) addAxis(cross(edge, other));
  }
  for (const edge of edgesB) addAxis(cross(normalB, edge));
  for (const axis of axes) {
    let minA = Infinity;
    let maxA = -Infinity;
    let minB = Infinity;
    let maxB = -Infinity;
    for (let index = 0; index < 3; index += 1) {
      const projectionA = vertices[index][0] * axis[0] + vertices[index][1] * axis[1] + vertices[index][2] * axis[2];
      const projectionB = vertices[index + 3][0] * axis[0] + vertices[index + 3][1] * axis[1] + vertices[index + 3][2] * axis[2];
      minA = Math.min(minA, projectionA);
      maxA = Math.max(maxA, projectionA);
      minB = Math.min(minB, projectionB);
      maxB = Math.max(maxB, projectionB);
    }
    if (maxA < minB - 1e-7 || maxB < minA - 1e-7) return false;
  }
  return axes.length > 0;
}

function pointInPolygon2D(x, z, polygon) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if ((a.z > z) !== (b.z > z)
      && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function colliderVerticalRangeAt(collider, x, z) {
  let minimum = Infinity;
  let maximum = -Infinity;
  const triangles = collider.triangles ?? [];
  for (let offset = 0; offset < triangles.length; offset += 9) {
    const ax = triangles[offset];
    const ay = triangles[offset + 1];
    const az = triangles[offset + 2];
    const bx = triangles[offset + 3];
    const by = triangles[offset + 4];
    const bz = triangles[offset + 5];
    const cx = triangles[offset + 6];
    const cy = triangles[offset + 7];
    const cz = triangles[offset + 8];
    const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(denominator) < 1e-8) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denominator;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denominator;
    const w = 1 - u - v;
    if (u < -1e-7 || v < -1e-7 || w < -1e-7) continue;
    const y = u * ay + v * by + w * cy;
    minimum = Math.min(minimum, y);
    maximum = Math.max(maximum, y);
  }
  return Number.isFinite(minimum) ? { minimum, maximum } : null;
}

function pointInsideCollider(point, collider) {
  if (collider.solid === false) return false;
  if (!collider.triangles?.length) {
    // Plain boxes are the compatibility representation used by the original
    // movement API; unlike an open triangle rock, they are solid volumes.
    return point.x >= collider.minX - COLLISION_EPSILON
      && point.x <= collider.maxX + COLLISION_EPSILON
      && point.y >= collider.minY - COLLISION_EPSILON
      && point.y <= collider.maxY + COLLISION_EPSILON
      && point.z >= collider.minZ - COLLISION_EPSILON
      && point.z <= collider.maxZ + COLLISION_EPSILON;
  }
  if (!collider.solid || !collider.solidPolygon?.length
    || !pointInPolygon2D(point.x, point.z, collider.solidPolygon)) return false;
  const range = colliderVerticalRangeAt(collider, point.x, point.z);
  return range !== null
    && point.y >= range.minimum - COLLISION_EPSILON
    && point.y <= range.maximum + COLLISION_EPSILON;
}

function anyVertexInside(container, candidate) {
  const triangles = candidate.triangles;
  if (triangles?.length) {
    for (let offset = 0; offset < triangles.length; offset += 3) {
      const point = {
        x: triangles[offset], y: triangles[offset + 1], z: triangles[offset + 2],
      };
      if (pointInsideCollider(point, container)) return true;
    }
    return false;
  }
  if (candidate.collisionPoints?.length) {
    return candidate.collisionPoints.some((point) => pointInsideCollider(point, container));
  }
  if (!candidate.triangles) {
    for (const x of [candidate.minX, candidate.maxX]) {
      for (const y of [candidate.minY, candidate.maxY]) {
        for (const z of [candidate.minZ, candidate.maxZ]) {
          if (pointInsideCollider({ x, y, z }, container)) return true;
        }
      }
    }
  }
  return false;
}

// AABBs are only a broad phase. Actual aircraft and world triangles are
// compared in the narrow phase so an oriented harvester's empty corners do not
// become invisible flight obstacles.
function colliderHitsBounds(collider, bounds) {
  if (!boundsOverlap(collider, bounds)) return false;
  hitBox.min.set(bounds.minX, bounds.minY, bounds.minZ);
  hitBox.max.set(bounds.maxX, bounds.maxY, bounds.maxZ);
  const aircraftTriangles = bounds.triangles;
  if (!collider.triangles) {
    if (!aircraftTriangles) return true;
    for (let offset = 0; offset < aircraftTriangles.length; offset += 9) {
      hitA.set(aircraftTriangles[offset], aircraftTriangles[offset + 1], aircraftTriangles[offset + 2]);
      hitB.set(aircraftTriangles[offset + 3], aircraftTriangles[offset + 4], aircraftTriangles[offset + 5]);
      hitC.set(aircraftTriangles[offset + 6], aircraftTriangles[offset + 7], aircraftTriangles[offset + 8]);
      hitTriangle.set(hitA, hitB, hitC);
      if (hitBox.intersectsTriangle(hitTriangle)) return true;
    }
    // Closed shapes can contain one another without any surface crossing.
    if (boundsInside(bounds, collider) && anyVertexInside(collider, bounds)) return true;
    if (boundsInside(collider, bounds) && anyVertexInside(bounds, collider)) return true;
    return false;
  }
  if (!aircraftTriangles) {
    for (let offset = 0; offset < collider.triangles.length; offset += 9) {
      hitA.set(collider.triangles[offset], collider.triangles[offset + 1], collider.triangles[offset + 2]);
      hitB.set(collider.triangles[offset + 3], collider.triangles[offset + 4], collider.triangles[offset + 5]);
      hitC.set(collider.triangles[offset + 6], collider.triangles[offset + 7], collider.triangles[offset + 8]);
      hitTriangle.set(hitA, hitB, hitC);
      if (hitBox.intersectsTriangle(hitTriangle)) return true;
    }
    return false;
  }

  for (let worldOffset = 0; worldOffset < collider.triangles.length; worldOffset += 9) {
    hitA.set(collider.triangles[worldOffset], collider.triangles[worldOffset + 1], collider.triangles[worldOffset + 2]);
    hitB.set(collider.triangles[worldOffset + 3], collider.triangles[worldOffset + 4], collider.triangles[worldOffset + 5]);
    hitC.set(collider.triangles[worldOffset + 6], collider.triangles[worldOffset + 7], collider.triangles[worldOffset + 8]);
    hitTriangle.set(hitA, hitB, hitC);
    // This is only a rejection test; a hit still requires triangle/triangle
    // intersection with the actual aircraft shape.
    if (!hitBox.intersectsTriangle(hitTriangle)) continue;
    for (let aircraftOffset = 0; aircraftOffset < aircraftTriangles.length; aircraftOffset += 9) {
      if (trianglesIntersect(collider.triangles, worldOffset, aircraftTriangles, aircraftOffset)) return true;
    }
  }

  // If one closed shape contains the other, no surface triangles cross.
  // AABB containment is a necessary cheap rejection for this fallback.
  if (bounds.solid && boundsInside(collider, bounds) && anyVertexInside(bounds, collider)) return true;
  if (collider.solid && boundsInside(bounds, collider) && anyVertexInside(collider, bounds)) return true;
  return false;
}

function triangleContactNormal(rock, shape, delta) {
  if (!rock.triangles?.length || !shape.triangles?.length) return null;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const edge1 = new THREE.Vector3();
  const edge2 = new THREE.Vector3();
  for (let worldOffset = 0; worldOffset < rock.triangles.length; worldOffset += 9) {
    a.set(rock.triangles[worldOffset], rock.triangles[worldOffset + 1], rock.triangles[worldOffset + 2]);
    b.set(rock.triangles[worldOffset + 3], rock.triangles[worldOffset + 4], rock.triangles[worldOffset + 5]);
    c.set(rock.triangles[worldOffset + 6], rock.triangles[worldOffset + 7], rock.triangles[worldOffset + 8]);
    for (let aircraftOffset = 0; aircraftOffset < shape.triangles.length; aircraftOffset += 9) {
      if (!trianglesIntersect(rock.triangles, worldOffset, shape.triangles, aircraftOffset)) continue;
      edge1.subVectors(b, a);
      edge2.subVectors(c, a);
      const normal = edge1.clone().cross(edge2).normalize();
      if (normal.lengthSq() < 1e-12) continue;
      // Face winding is not a reliable outward-normal contract for imported
      // hulls. Orient it toward the aircraft, then against the approach.
      const rockCenter = new THREE.Vector3(
        (rock.minX + rock.maxX) * 0.5,
        (rock.minY + rock.maxY) * 0.5,
        (rock.minZ + rock.maxZ) * 0.5,
      );
      const shapeCenter = new THREE.Vector3(
        (shape.minX + shape.maxX) * 0.5,
        (shape.minY + shape.maxY) * 0.5,
        (shape.minZ + shape.maxZ) * 0.5,
      );
      if (normal.dot(shapeCenter.sub(rockCenter)) < 0) normal.negate();
      if (normal.dot(delta) > 0) normal.negate();
      return normal;
    }
  }
  return null;
}

function contactNormalForCollision(rock, shape, previous, delta) {
  const triangleNormal = triangleContactNormal(rock, shape, delta);
  if (triangleNormal) return triangleNormal;

  // Plain boxes and containment fallback use the least-penetrated AABB axis.
  // For a swept hit, the previous bounds identify the approached face even
  // when the current shape has already passed through the obstacle.
  const axes = ['x', 'y', 'z'];
  const overlaps = {};
  for (const axis of axes) {
    overlaps[axis] = Math.min(shape[`max${axis.toUpperCase()}`], rock[`max${axis.toUpperCase()}`])
      - Math.max(shape[`min${axis.toUpperCase()}`], rock[`min${axis.toUpperCase()}`]);
  }
  const axis = axes.reduce((best, candidate) => (
    overlaps[candidate] < overlaps[best] ? candidate : best
  ), 'x');
  const previousCenter = (previous[`min${axis.toUpperCase()}`] + previous[`max${axis.toUpperCase()}`]) * 0.5;
  const rockCenter = (rock[`min${axis.toUpperCase()}`] + rock[`max${axis.toUpperCase()}`]) * 0.5;
  const sign = Math.abs(previousCenter - rockCenter) > 1e-8
    ? Math.sign(previousCenter - rockCenter)
    : -Math.sign(delta[axis] || 1);
  return new THREE.Vector3().setComponent(
    { x: 0, y: 1, z: 2 }[axis], sign,
  );
}

function translateColliderY(collider, offset) {
  const triangles = collider.triangles
    ? Array.from(collider.triangles)
    : undefined;
  if (triangles) {
    for (let index = 1; index < triangles.length; index += 3) triangles[index] += offset;
  }
  const collisionPoints = collider.collisionPoints?.map(
    (point) => new THREE.Vector3(point.x, point.y + offset, point.z),
  );
  return {
    ...collider,
    minY: collider.minY + offset,
    maxY: collider.maxY + offset,
    collisionMinY: collider.collisionMinY === undefined
      ? undefined
      : collider.collisionMinY + offset,
    triangles,
    collisionPoints,
  };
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
  const animationClips = withoutRootMotion(animations, source);
  const mixer = new THREE.AnimationMixer(model);
  const landedAction = mixer.clipAction(animationClips[0]);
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
  const landedWingBoxes = measureWingBoxes(model, landedCameraPivot.z);
  const bodyBounds = measureBodyBounds(model);
  const fuselageHull = createFuselageHull(model);
  // Sample the wing hubs in the flying pose, then restore the landed pose for
  // normalization, collision generation, and the parked vehicle.
  landedAction.reset();
  landedAction.play();
  mixer.setTime(START_DURATION + LIFTOFF_DURATION);
  const flyingCameraPivot = measureWingPivot(model);
  const flyingWingBoxes = measureWingBoxes(model, flyingCameraPivot.z);
  landedAction.reset();
  landedAction.play();
  mixer.setTime(0);
  landedAction.paused = true;

  return {
    model,
    animations: animationSegments(animationClips),
    localBounds: bounds,
    fuselageHull,
    bodyBounds,
    wingBoxes: {
      landed: landedWingBoxes,
      flying: flyingWingBoxes,
    },
    wingSplitZ: landedCameraPivot.z,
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
    yawLeft: has('KeyQ'),
    yawRight: has('KeyE'),
    up: has('Space'),
    down: has('ShiftLeft', 'ShiftRight'),
  };
}

export class OrnithopterVehicle {
  constructor(asset, {
    site = ORNITHOPTER_SITE,
    heightAt: sampleHeight = heightAt,
    playArea = PLAY_AREA,
    colliders = [],
    worldColliders,
    audio = null,
    dust = null,
  } = {}) {
    if (!asset?.model || !asset?.animations || !asset?.fuselageHull) {
      throw new Error('A loaded ornithopter model and fuselage hull are required');
    }
    this.site = site;
    this.audio = audio;
    this.dust = dust;
    this.dustEmission = [0, 0];
    this.dustInnerPosition = new THREE.Vector3();
    this.dustTipPosition = new THREE.Vector3();
    this.heightAt = sampleHeight;
    this.playArea = playArea;
    this.worldColliders = worldColliders ?? colliders;
    this.fuselageHull = asset.fuselageHull;
    this.bodyBounds = (asset.bodyBounds ?? asset.fuselageHull.bounds).clone();
    this.assetWingBoxes = {
      landed: (asset.wingBoxes?.landed ?? []).map(cloneBox),
      flying: (asset.wingBoxes?.flying ?? []).map(cloneBox),
    };
    this.wingSplitZ = asset.wingSplitZ ?? asset.cameraPivots?.landed?.z ?? 0;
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
        if (!material) continue;
        // The source is highly metallic, but the scene has no environment map.
        // Metalness therefore removes diffuse light instead of providing useful
        // reflections. Keep a little metal while restoring readable surfaces.
        material.metalness = Math.min(material.metalness ?? 0, 0.2);
        material.roughness = Math.max(material.roughness ?? 0.5, 0.78);
        if (Number.isFinite(material.specularIntensity)) {
          material.specularIntensity = Math.min(material.specularIntensity, 0.35);
        }
        if (material.emissive) {
          // Modulate the lift by the base-color texture. Without this map the
          // emissive color is white and washes out all of the painted panels.
          material.emissive.copy(material.color).multiplyScalar(ORNITHOPTER_EMISSIVE_BOOST);
          material.emissiveMap = material.map ?? null;
        }
        if (material.name === 'MAIN.001') {
          // Alpha blending lets dust show through the fuselage. Use opaque alpha
          // cutout instead so the body writes depth before the dust renders.
          material.transparent = false;
          material.depthWrite = true;
          material.depthTest = true;
          material.alphaTest = 0.5;
        }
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
    this.orientation = new THREE.Quaternion();
    this.angularVelocity = new THREE.Vector3();
    this.collider = {};
    this.bodyCollider = { kind: 'body' };
    this.wingColliders = [0, 1].map((side) => ({ side, kind: 'wing' }));
    this.colliders = [this.collider, this.bodyCollider, ...this.wingColliders];
    this.localWingBoxes = this.assetWingBoxes.landed.map(cloneBox);
    this.currentActionName = null;
    this.wingPoseAction = null;
    this.wingPoseTime = -1;
    this.reset();
  }

  reset() {
    this.audio?.stop();
    this.mode = 'parked';
    this.dustEmission = [0, 0];
    this.elapsed = 0;
    this.flightTime = 0;
    this.landingPending = false;
    this.yaw = this.site.yaw ?? 0;
    this.pitch = 0;
    this.roll = 0;
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.diveRecovery = null;
    this.diveInputHeld = false;
    const spawn = this.findSafeParkingPose();
    this.spawnPose = spawn;
    this.position.set(spawn.x, spawn.y, spawn.z);
    this.yaw = spawn.yaw;
    this.pitch = spawn.pitch;
    this.roll = spawn.roll;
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
    this.currentActionName = name;
    // Apply the new clip's first pose immediately so collision measurement
    // never caches the preceding stage at the same zero timestamp.
    this.mixer.update(0);
    return action;
  }

  syncTransform() {
    // The flight integrator and parking-pose solver both use YXZ. Keep the
    // rendered Euler rotation in that same order instead of silently using
    // Three.js's default XYZ order and changing the orientation on handoff.
    this.group.rotation.set(this.roll, this.yaw, this.pitch, 'YXZ');
    this.orientation.setFromEuler(this.group.rotation);
    this.group.updateMatrixWorld(true);
  }

  readFlightOrientation() {
    const euler = new THREE.Euler().setFromQuaternion(this.orientation, 'YXZ');
    this.roll = euler.x;
    this.yaw = euler.y;
    this.pitch = euler.z;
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
    const lowestBody = Number.isFinite(this.bodyCollider.minY)
      ? this.bodyCollider.minY
      : this.position.y + this.bodyBounds.min.y;
    const support = this.supportHeightAt(
      this.position.x, this.position.z, lowestBody + 0.25,
    );
    return Math.max(0, lowestBody - support);
  }

  flightReadouts() {
    this.syncTransform();
    this.updateCollider();
    return {
      speed: this.velocity.length(),
      altitude: this.altitudeAboveGround(),
    };
  }

  flightAnimationRate() {
    // Vertical motion takes priority: climbing keeps normal playback, while a
    // dive uses the fastest flap. Level horizontal movement is 25% faster;
    // hovering (including a stationary climb) uses normal playback.
    if (this.velocity.y < -0.01) return 1.5;
    if (this.velocity.y > 0.01) return 1;
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    return horizontalSpeed > 0.01 ? 1.25 : 1;
  }

  landingSafetyReason() {
    this.syncTransform();
    this.updateCollider();
    if (this.mode !== 'flying') return 'mode';
    if (this.altitudeAboveGround() > LANDING_PROMPT_HEIGHT) return 'height';
    if (!this.isSafeLandingPosition()) return 'position';
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizontalSpeed > LANDING_MAX_HORIZONTAL_SPEED) return 'speed';
    if (Math.abs(this.velocity.y) > LANDING_MAX_VERTICAL_SPEED) return 'vertical';
    const alignment = terrainAlignment(this.heightAt, this.position.x, this.position.z, this.yaw);
    const attitudeError = Math.hypot(
      this.pitch - alignment.pitch, this.roll - alignment.roll,
    );
    if (attitudeError > MAX_LANDING_TILT) return 'attitude';
    return null;
  }

  canRequestLanding() {
    return this.landingSafetyReason() === null;
  }

  updateWingBoxes() {
    const action = this.actions[this.currentActionName];
    const time = action?.time ?? 0;
    if (this.wingPoseAction === this.currentActionName
      && Math.abs(this.wingPoseTime - time) < 1e-8
      && this.localWingBoxes.length) return;
    const inverse = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const measured = measureWingBoxes(this.model, this.wingSplitZ, inverse);
    this.localWingBoxes = measured.length
      ? measured
      : this.assetWingBoxes.landed.map(cloneBox);
    this.wingPoseAction = this.currentActionName;
    this.wingPoseTime = time;
  }

  updateCollider() {
    this.updateWingBoxes();
    const transformed = transformFuselageCollider(this.fuselageHull, this.group.matrixWorld);
    Object.assign(this.collider, transformed);
    // Keep the walker's original side-hull behavior: the body is above its
    // head, but the aircraft origin still provides a solid lower boundary.
    this.collider.minY = Math.min(transformed.minY, this.position.y);
    Object.assign(this.bodyCollider, makeBoxCollider(
      this.bodyBounds, this.group.matrixWorld, 'body',
    ));
    this.bodyCollider.disabled = false;

    for (const collider of this.wingColliders) {
      const localBox = this.localWingBoxes.find((box) => box.side === collider.side);
      if (!localBox) {
        Object.assign(collider, {
          disabled: true, minX: 1, maxX: 0, minY: 1, maxY: 0,
          minZ: 1, maxZ: 0, solid: false, solidPolygon: [], triangles: [],
          collisionPoints: [],
        });
        continue;
      }
      Object.assign(collider, makeBoxCollider(
        localBox, this.group.matrixWorld, 'wing', collider.side,
      ));
      collider.disabled = false;
    }
  }

  getFlightBounds() {
    return this.colliders.filter((collider) => !collider.disabled).map((collider) => ({
      minX: collider.minX,
      maxX: collider.maxX,
      minY: collider.collisionMinY ?? collider.minY,
      maxY: collider.maxY,
      minZ: collider.minZ,
      maxZ: collider.maxZ,
      kind: collider.kind,
      side: collider.side,
      solid: collider.solid,
      solidPolygon: collider.solidPolygon,
      triangles: collider.triangles,
      collisionPoints: collider.collisionPoints,
    }));
  }

  supportHeightAt(x, z, previousY = Infinity) {
    let support = this.heightAt(x, z);
    for (const collider of this.worldColliders) {
      const surface = colliderSurfaceAt(collider, x, z);
      if (surface !== -Infinity && previousY >= surface - 0.18) {
        support = Math.max(support, surface);
      }
    }
    return support;
  }

  restOnSurface() {
    const previousY = this.position.y + this.bodyBounds.min.y + 0.25;
    let pose = this.evaluateParkingPose(
      this.position.x, this.position.z, this.yaw, [this.assetWingBoxes.landed], previousY,
    );
    if (!pose.safe && pose.tilt > MAX_LANDING_TILT) {
      pose = this.evaluateParkingPose(
        this.position.x, this.position.z, this.yaw, [this.assetWingBoxes.landed], previousY,
        { clampTilt: true },
      );
    }
    this.position.y = pose.y;
    this.pitch = pose.pitch;
    this.roll = pose.roll;
    this.velocity.set(0, 0, 0);
    this.syncTransform();
    this.updateCollider();
  }

  evaluateParkingPose(
    x, z, yaw, wingBoxSets, previousY = Infinity,
    { clampTilt = false, allowWorldSupport = true } = {},
  ) {
    const alignment = terrainAlignment(this.heightAt, x, z, yaw);
    let pitch = alignment.pitch;
    let roll = alignment.roll;
    const makeRotation = (pitchAngle, rollAngle) => new THREE.Quaternion().setFromEuler(
      new THREE.Euler(rollAngle, yaw, pitchAngle, 'YXZ'),
    );
    const tiltOf = (rotation) => {
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
      return Math.acos(THREE.MathUtils.clamp(up.y, -1, 1));
    };
    let rotation = makeRotation(pitch, roll);
    let tilt = tiltOf(rotation);
    if (clampTilt && tilt > MAX_LANDING_TILT) {
      // Limit the actual combined pitch/roll attitude, not just the two slope
      // estimates. Binary search keeps the result at or below ten degrees.
      const fullPitch = pitch;
      const fullRoll = roll;
      let low = 0;
      let high = 1;
      for (let iteration = 0; iteration < 18; iteration += 1) {
        const scale = (low + high) * 0.5;
        const candidate = makeRotation(fullPitch * scale, fullRoll * scale);
        if (tiltOf(candidate) > MAX_LANDING_TILT) high = scale;
        else low = scale;
      }
      pitch = fullPitch * low;
      roll = fullRoll * low;
      rotation = makeRotation(pitch, roll);
      tilt = tiltOf(rotation);
    }
    const support = this.supportHeightAt(
      x, z, previousY === Infinity ? Infinity : previousY,
    );
    const matrixAtZero = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z), rotation, new THREE.Vector3(1, 1, 1),
    );
    const colliders = [makeBoxCollider(this.bodyBounds, matrixAtZero, 'body')];
    for (const boxes of wingBoxSets) {
      for (const box of boxes) {
        if (!box.isEmpty()) colliders.push(makeBoxCollider(box, matrixAtZero, 'wing', box.side));
      }
    }

    const groundAt = (pointX, pointZ) => {
      let ground = this.heightAt(pointX, pointZ);
      for (const rock of this.worldColliders) {
        const surface = colliderSurfaceAt(rock, pointX, pointZ);
        if (surface !== -Infinity && previousY >= surface - 0.18) {
          ground = Math.max(ground, surface);
        }
      }
      return ground;
    };

    // Rest on the lowest gear contacts, not on an artificial offset that sinks
    // the whole aircraft. Other body samples are checked afterward so a small
    // amount of leg clipping is tolerated without hiding larger intersections.
    let restingY = -Infinity;
    let minimumGround = Infinity;
    let maximumGround = -Infinity;
    const bodyPenetrationSamples = [];
    const wingPenetrationSamples = [];
    for (const collider of colliders) {
      const samples = collider.collisionPoints.map((point) => ({
        point,
        ground: groundAt(point.x, point.z),
      }));
      for (const sample of samples) {
        minimumGround = Math.min(minimumGround, sample.ground);
        maximumGround = Math.max(maximumGround, sample.ground);
      }
      let contacts = samples;
      if (collider.kind === 'body' && samples.length) {
        const lowest = Math.min(...samples.map((sample) => sample.point.y));
        contacts = samples.filter((sample) => sample.point.y <= lowest + 0.05);
      }
      const clearance = collider.kind === 'wing' ? WING_GROUND_CLEARANCE : 0;
      for (const sample of contacts) {
        restingY = Math.max(restingY, sample.ground + clearance - sample.point.y);
      }
      const destination = collider.kind === 'wing' ? wingPenetrationSamples : bodyPenetrationSamples;
      destination.push(...samples);
    }
    if (!Number.isFinite(restingY)) restingY = support - this.bodyBounds.min.y;

    let bodyPenetration = 0;
    let wingPenetration = 0;
    for (const sample of bodyPenetrationSamples) {
      bodyPenetration = Math.max(
        bodyPenetration, sample.ground - (sample.point.y + restingY),
      );
    }
    for (const sample of wingPenetrationSamples) {
      wingPenetration = Math.max(
        wingPenetration, sample.ground - (sample.point.y + restingY),
      );
    }

    let worldHits = 0;
    for (const collider of colliders) {
      const worldBounds = translateColliderY(collider, restingY);
      for (const rock of this.worldColliders) {
        if (!colliderHitsBounds(rock, worldBounds)) continue;
        const surface = this.surfaceUnderBounds(rock, worldBounds, worldBounds);
        const supportedFromAbove = allowWorldSupport && surface !== -Infinity
          && previousY >= surface - 0.18
          && worldBounds.minY <= surface + LEG_GROUND_ALLOWANCE + 0.1;
        if (!supportedFromAbove) worldHits += 1;
      }
    }
    const terrainVariation = maximumGround - minimumGround;
    return {
      x,
      z,
      yaw,
      y: restingY,
      support,
      pitch,
      roll,
      tilt,
      penetration: Math.max(bodyPenetration, wingPenetration),
      bodyPenetration,
      wingPenetration,
      terrainVariation,
      worldHits,
      safe: tilt <= MAX_LANDING_TILT + 1e-6
        && bodyPenetration <= LEG_GROUND_ALLOWANCE + 1e-6
        && wingPenetration <= WING_GROUND_CLEARANCE + 1e-6
        && worldHits === 0,
    };
  }

  isSafeLandingPosition() {
    const previousY = this.position.y + this.bodyBounds.min.y + 0.25;
    // Touchdown folds the wings before power-down, so the final site only
    // needs clearance for the landed configuration. Deployed wings still
    // collide normally throughout flight and the touchdown transition.
    return this.evaluateParkingPose(
      this.position.x, this.position.z, this.yaw, [this.assetWingBoxes.landed], previousY,
    ).safe;
  }

  findSafeParkingPose() {
    const baseYaw = this.site.yaw ?? 0;
    const yawOffsets = [0, Math.PI / 2, Math.PI, -Math.PI / 2,
      Math.PI / 4, -Math.PI / 4, Math.PI * 0.75, -Math.PI * 0.75];
    const offsets = [{ x: 0, z: 0 }];
    for (const radius of [8, 16, 24, 32, 48, 64, 80, 96, 128, 160]) {
      for (let index = 0; index < 16; index += 1) {
        const angle = index / 16 * Math.PI * 2;
        offsets.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius });
      }
    }
    const wingBoxSets = [this.assetWingBoxes.landed];
    for (const offset of offsets) {
      for (const yawOffset of yawOffsets) {
        const x = THREE.MathUtils.clamp(this.site.x + offset.x, -this.playArea, this.playArea);
        const z = THREE.MathUtils.clamp(this.site.z + offset.z, -this.playArea, this.playArea);
        const yaw = baseYaw + yawOffset;
        // Collision geometry is valid support when the aircraft is above it;
        // side intersections are still rejected by worldHits.
        const pose = this.evaluateParkingPose(x, z, yaw, wingBoxSets, Infinity);
        if (pose.safe) return pose;
        // Never disguise a steep spawn as safe by clamping its attitude. Search
        // for a site whose actual surface alignment is within the landing cap.
      }
    }
    throw new Error('No safe ornithopter parking pose was found');
  }

  surfaceUnderBounds(rock, bounds, shape = bounds) {
    let surface = -Infinity;
    if (shape.collisionPoints?.length) {
      for (const point of shape.collisionPoints) {
        surface = Math.max(surface, colliderSurfaceAt(rock, point.x, point.z));
      }
      return surface;
    }
    const xValues = [bounds.minX, (bounds.minX + bounds.maxX) * 0.5, bounds.maxX];
    const zValues = [bounds.minZ, (bounds.minZ + bounds.maxZ) * 0.5, bounds.maxZ];
    for (const x of xValues) {
      for (const z of zValues) {
        surface = Math.max(surface, colliderSurfaceAt(rock, x, z));
      }
    }
    return surface;
  }

  terrainPenetration(allowLegClipping = false) {
    let penetration = 0;
    for (const collider of this.colliders) {
      if (collider.disabled) continue;
      const allowance = allowLegClipping
        && (collider.kind === 'body' || collider.kind === 'fuselage')
        ? LEG_GROUND_ALLOWANCE
        : 0;
      for (const point of collider.collisionPoints) {
        penetration = Math.max(
          penetration, this.heightAt(point.x, point.z) - point.y - allowance,
        );
      }
      if (!collider.collisionPoints?.length) {
        const ground = this.heightAt(
          (collider.minX + collider.maxX) * 0.5,
          (collider.minZ + collider.maxZ) * 0.5,
        );
        penetration = Math.max(
          penetration,
          ground - (collider.collisionMinY ?? collider.minY) - allowance,
        );
      }
    }
    return penetration;
  }

  applyContactResponse(normal, friction = 0.06) {
    if (normal.lengthSq() < 1e-12) return;
    normal.normalize();
    const inwardSpeed = this.velocity.dot(normal);
    if (inwardSpeed < 0) this.velocity.addScaledVector(normal, -inwardSpeed);
    const normalSpeed = this.velocity.dot(normal);
    const tangent = this.velocity.clone().addScaledVector(normal, -normalSpeed);
    tangent.multiplyScalar(1 - friction);
    this.velocity.copy(tangent).addScaledVector(normal, normalSpeed);
  }

  resolveFlightCollisions(previousBounds = this.getFlightBounds(), previousPosition = null) {
    this.syncTransform();
    this.updateCollider();
    const initialBounds = this.getFlightBounds();
    const targetPosition = this.position.clone();
    let originPosition = previousPosition?.clone() ?? null;
    if (!originPosition && initialBounds.length && previousBounds.length) {
      // Direct callers may supply only the previous bounds. Recover the
      // translation from the first rigidly attached shape in that case.
      const current = initialBounds[0];
      const previous = previousBounds[0];
      originPosition = targetPosition.clone().sub(new THREE.Vector3(
        (current.minX + current.maxX - previous.minX - previous.maxX) * 0.5,
        (current.minY + current.maxY - previous.minY - previous.maxY) * 0.5,
        (current.minZ + current.maxZ - previous.minZ - previous.maxZ) * 0.5,
      ));
    }
    originPosition ??= targetPosition.clone();
    const respondedContacts = new Set();
    const respondToContact = (key, normal, friction) => {
      if (respondedContacts.has(key)) return;
      respondedContacts.add(key);
      this.applyContactResponse(normal, friction);
    };

    for (let pass = 0; pass < 3; pass += 1) {
      this.syncTransform();
      this.updateCollider();
      const currentBounds = this.getFlightBounds();
      let corrected = false;
      for (let shapeIndex = 0; shapeIndex < currentBounds.length; shapeIndex += 1) {
        const shape = currentBounds[shapeIndex];
        const previous = previousBounds[shapeIndex] ?? shape;
        for (const [rockIndex, rock] of this.worldColliders.entries()) {
          const currentHits = colliderHitsBounds(rock, shape);
          const previousHits = colliderHitsBounds(rock, previous);
          const delta = targetPosition.clone().sub(originPosition);
          let sweptHits = false;
          if (!currentHits && !previousHits && delta.lengthSq() > 1e-12) {
            // The union is only a broad phase. Actual transformed candidates
            // are tested below, so empty oriented-AABB corners remain harmless.
            const swept = {
              ...shape,
              minX: Math.min(previous.minX, shape.minX),
              maxX: Math.max(previous.maxX, shape.maxX),
              minY: Math.min(previous.minY, shape.minY),
              maxY: Math.max(previous.maxY, shape.maxY),
              minZ: Math.min(previous.minZ, shape.minZ),
              maxZ: Math.max(previous.maxZ, shape.maxZ),
            };
            sweptHits = colliderHitsBounds(rock, swept);
          }
          if (!currentHits && (previousHits || !sweptHits)) continue;
          const surface = currentHits ? this.surfaceUnderBounds(rock, shape, shape) : -Infinity;
          const previousBottom = previous.minY;

          // Descending onto a real triangle surface is support, not a side
          // impact. Use the highest sampled surface under this aircraft part.
          if (currentHits && this.velocity.y <= 0 && surface !== -Infinity
            && previousBottom >= surface - 0.6 && shape.minY < surface) {
            this.position.y += surface - shape.minY + COLLISION_EPSILON;
            respondToContact(`${shapeIndex}:${rockIndex}:surface`, new THREE.Vector3(0, 1, 0), 0.04);
            corrected = true;
            break;
          }

          // Only a descending part that was above the obstacle can be placed
          // on its top. A horizontal side impact must not become a roof teleport.
          if (currentHits && this.velocity.y <= 0 && previousBottom >= rock.maxY - 0.1
            && shape.minY < rock.maxY) {
            const top = surface !== -Infinity ? surface : rock.maxY;
            this.position.y += top - shape.minY + COLLISION_EPSILON;
            respondToContact(`${shapeIndex}:${rockIndex}:top`, new THREE.Vector3(0, 1, 0), 0.04);
            corrected = true;
            break;
          }

          // Roll back along the actual previous-to-current motion, testing the
          // narrow phase at each candidate. This avoids using an oriented
          // obstacle's world AABB as a push-out volume.
          let contactNormal;
          if (!previousHits && delta.lengthSq() > 1e-12) {
            let safe = 0;
            let blocked = 1;
            for (let iteration = 0; iteration < 10; iteration += 1) {
              const fraction = (safe + blocked) * 0.5;
              this.position.copy(originPosition).addScaledVector(delta, fraction);
              this.syncTransform();
              this.updateCollider();
              const candidate = this.getFlightBounds()[shapeIndex];
              if (candidate && colliderHitsBounds(rock, candidate)) blocked = fraction;
              else safe = fraction;
            }
            if (!currentHits && blocked >= 1) {
              this.position.copy(targetPosition);
              this.syncTransform();
              this.updateCollider();
              continue;
            }
            this.position.copy(originPosition).addScaledVector(delta, safe);
            // Use the approached face, not the motion vector: an oblique
            // impact must retain its tangential momentum.
            contactNormal = triangleContactNormal(rock, shape, delta)
              ?? contactNormalForCollision(rock, previous, previous, delta);
          } else {
            // This is only for an already-overlapping or zero-motion direct
            // call. Move away from the obstacle center without using overlap
            // extents; normal flight always has a previous safe pose above.
            const direction = new THREE.Vector3(
              (previous.minX + previous.maxX - rock.minX - rock.maxX) * 0.5,
              (previous.minY + previous.maxY - rock.minY - rock.maxY) * 0.5,
              (previous.minZ + previous.maxZ - rock.minZ - rock.maxZ) * 0.5,
            );
            if (direction.lengthSq() < 1e-12) direction.copy(this.velocity).multiplyScalar(-1);
            if (direction.lengthSq() < 1e-12) direction.set(1, 0, 0);
            contactNormal = contactNormalForCollision(rock, shape, previous, delta)
              ?? direction.clone().normalize();
            direction.normalize().multiplyScalar(COLLISION_EPSILON * 8);
            this.position.add(direction);
          }
          respondToContact(`${shapeIndex}:${rockIndex}:side`, contactNormal, 0.08);
          corrected = true;
          targetPosition.copy(this.position);
          break;
        }
        if (corrected) break;
      }

      const terrain = this.terrainPenetration(
        this.mode === 'touchdown' || this.mode === 'powerdown',
      );
      if (terrain > COLLISION_EPSILON) {
        this.position.y += terrain + COLLISION_EPSILON;
        respondToContact('terrain', new THREE.Vector3(0, 1, 0), 0.04);
        corrected = true;
        targetPosition.copy(this.position);
      }
      if (!corrected) break;
    }
    this.applyFlightBounds();
    this.syncTransform();
    this.updateCollider();
  }

  enter() {
    if (this.mode !== 'parked') return false;
    this.mode = 'starting';
    this.elapsed = 0;
    this.takeoffGround = this.position.y;
    this.takeoffPitch = this.pitch;
    this.takeoffRoll = this.roll;
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.diveRecovery = null;
    this.diveInputHeld = false;
    this.landingPending = false;
    try {
      const unlocking = this.audio?.unlock?.();
      unlocking?.catch?.(() => {});
    } catch { /* Audio remains optional if the browser refuses to unlock it. */ }
    this.audio?.play('start');
    this.playAction('start', THREE.LoopOnce);
    return true;
  }

  prepareLandingPose() {
    const previousY = this.position.y + this.bodyBounds.min.y + 0.25;
    const pose = this.evaluateParkingPose(
      this.position.x,
      this.position.z,
      this.yaw,
      [this.assetWingBoxes.landed],
      previousY,
    );
    this.landingFromY = this.position.y;
    this.landingFromPitch = this.pitch;
    this.landingFromRoll = this.roll;
    this.landingGround = pose.y;
    this.landingPitch = pose.pitch;
    this.landingRoll = pose.roll;
    this.landingYaw = this.yaw;
  }

  requestLanding() {
    if (!this.canRequestLanding()) return false;
    this.prepareLandingPose();
    // Keep the dynamic velocity at the request. The touchdown flare below
    // applies a bounded brake instead of erasing momentum on the X keypress.
    this.diveRecovery = null;
    this.diveInputHeld = false;
    this.mode = 'touchdown';
    this.elapsed = 0;
    // Keep the flight loop and its animation running until the current audio
    // loop ends. Without an active flight clip there is no reason to wait.
    if (this.audio?.isPlaying('flight') && this.audio.finishLoop?.()) {
      this.landingPending = true;
    } else {
      this.beginTouchdown();
    }
    return true;
  }

  beginTouchdown() {
    this.landingPending = false;
    this.prepareLandingPose();
    this.angularVelocity.set(0, 0, 0);
    this.elapsed = 0;
    this.playAction('touchdown', THREE.LoopOnce);
    // OrnithopterAudio.play stops flight before starting this clip, so the two
    // sounds can never overlap even if a state transition happens in one frame.
    this.audio?.play('landing');
  }

  applyFlightBounds() {
    const ground = this.heightAt(this.position.x, this.position.z);
    if (this.position.y > ground + MAX_ALTITUDE) {
      this.position.y = ground + MAX_ALTITUDE;
      this.velocity.y = Math.min(0, this.velocity.y);
    }
    // The parking origin is below the flying minimum because the normalized
    // model's lowest body vertex is above its origin. Keep that offset during
    // grounded animation transitions; otherwise touchdown is clamped 0.25
    // units high and power-down visibly snaps down to the parking pose.
    const groundedTransition = this.mode === 'starting'
      || this.mode === 'liftoff' || this.mode === 'touchdown'
      || this.mode === 'powerdown';
    if (!groundedTransition && this.position.y < ground + MIN_FLIGHT_HEIGHT) {
      this.position.y = ground + MIN_FLIGHT_HEIGHT;
      this.velocity.y = Math.max(0, this.velocity.y);
    }
    if (this.position.x >= this.playArea) {
      this.position.x = this.playArea;
      this.velocity.x = Math.min(0, this.velocity.x);
    } else if (this.position.x <= -this.playArea) {
      this.position.x = -this.playArea;
      this.velocity.x = Math.max(0, this.velocity.x);
    }
    if (this.position.z >= this.playArea) {
      this.position.z = this.playArea;
      this.velocity.z = Math.min(0, this.velocity.z);
    } else if (this.position.z <= -this.playArea) {
      this.position.z = -this.playArea;
      this.velocity.z = Math.max(0, this.velocity.z);
    }
  }

  applyLandingBrake(dt, horizontalOnly = false) {
    const previousBounds = this.getFlightBounds();
    const previousPosition = this.position.clone();
    const speed = horizontalOnly
      ? Math.hypot(this.velocity.x, this.velocity.z)
      : this.velocity.length();
    if (speed > 1e-8) {
      const retained = Math.max(0, speed - LANDING_BRAKE_ACCELERATION * dt) / speed;
      if (horizontalOnly) {
        this.velocity.x *= retained;
        this.velocity.z *= retained;
        this.position.x += this.velocity.x * dt;
        this.position.z += this.velocity.z * dt;
      } else {
        this.velocity.multiplyScalar(retained);
        this.position.addScaledVector(this.velocity, dt);
      }
    }
    this.syncTransform();
    this.updateCollider();
    this.resolveFlightCollisions(previousBounds, previousPosition);
    this.applyFlightBounds();
    this.syncTransform();
    this.updateCollider();
  }

  updateLandingWait(dt) {
    const rate = this.flightAnimationRate();
    // The flight sound keeps its original pitch and duration. Only the wing
    // animation responds to the current flight state.
    this.mixer.update(dt * rate);
    this.applyLandingBrake(dt);
    if (!this.audio?.isPlaying('flight')) this.beginTouchdown();
  }

  updateFlight(dt, controls = {}) {
    this.syncTransform();
    this.updateCollider();
    if (!Number.isFinite(dt) || !(dt > 0)) return;

    // Start recovery on the Shift release frame. Pressing Shift again cancels
    // it; a direction reversal cancels the old heading's recovery as well.
    const diveReleased = this.diveInputHeld && !controls.down;
    if (controls.down) this.diveRecovery = null;
    if (diveReleased) {
      const startSpeed = this.velocity.length();
      this.diveRecovery = startSpeed > DIVE_RECOVERY_END_SPEED
        ? { elapsed: 0 }
        : null;
    }
    this.diveInputHeld = Boolean(controls.down);

    const forwardInput = Number(Boolean(controls.forward)) - Number(Boolean(controls.back));
    const strafeInput = Number(Boolean(controls.left)) - Number(Boolean(controls.right));
    const forwardPressed = Boolean(controls.forward || controls.back);
    const forward = this.forwardVector();
    const right = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const horizontalVelocity = new THREE.Vector3(this.velocity.x, 0, this.velocity.z);
    const opposingForward = forwardPressed
      && horizontalVelocity.dot(forward) * forwardInput < -1e-6;
    const opposingStrafe = horizontalVelocity.dot(right) * strafeInput > 1e-6;
    if (opposingForward || opposingStrafe) this.diveRecovery = null;

    // A descent command close to the ground is a landing approach, not a
    // high-altitude dive. Level to the local support plane and retain vertical
    // damping so Shift can be used to settle without making the landing gate
    // impossible or suddenly dropping the aircraft.
    const landingAttitude = controls.down
      && this.altitudeAboveGround() <= LANDING_ASSIST_HEIGHT
      ? terrainAlignment(this.heightAt, this.position.x, this.position.z, this.yaw)
      : null;

    // Bound both time and travel per step. The existing rollback narrow phase
    // then sees each small movement instead of a full 50 ms frame at dive speed.
    const speed = Math.max(1, this.velocity.length());
    const maxStep = Math.min(FLIGHT_MAX_SUBSTEP, FLIGHT_MAX_TRAVEL / speed);
    const steps = Math.max(1, Math.ceil(dt / maxStep));
    const stepDt = dt / steps;
    for (let step = 0; step < steps; step += 1) {
      const previousBounds = this.getFlightBounds();
      const previousPosition = this.position.clone();
      const recoveryBrake = this.diveRecovery
        ? FLIGHT_RECOVERY_BRAKE_ACCELERATION : 0;
      integrateFlightDynamics(this, controls, stepDt, { recoveryBrake, landingAttitude });
      this.readFlightOrientation();
      if (this.diveRecovery) {
        this.diveRecovery.elapsed += stepDt;
        if (this.diveRecovery.elapsed >= DIVE_RECOVERY_DURATION - 1e-9) {
          this.diveRecovery = null;
        }
      }
      this.syncTransform();
      this.updateCollider();
      this.resolveFlightCollisions(previousBounds, previousPosition);
      this.applyFlightBounds();
      this.syncTransform();
      this.updateCollider();
    }
  }

  wingDustPosition(side, atTip, target) {
    const box = this.localWingBoxes.find((candidate) => candidate.side === side);
    if (!box) return null;
    const tipZ = side === 0 ? box.min.z : box.max.z;
    const hubZ = side === 0 ? box.max.z : box.min.z;
    // Stay outboard of the fuselage. The inner-wing puff is smaller; the
    // outboard puff sits close to the measured animated wing tip.
    const span = atTip ? 0.92 : 0.55;
    target.set(
      (box.min.x + box.max.x) * 0.5,
      0,
      THREE.MathUtils.lerp(hubZ, tipZ, span),
    ).applyMatrix4(this.group.matrixWorld);
    target.y = this.heightAt(target.x, target.z) + 0.2;
    return target;
  }

  emitWingDust(side, count, atTip, intensity) {
    if (count < 1) return;
    const position = this.wingDustPosition(side, atTip, atTip
      ? this.dustTipPosition
      : this.dustInnerPosition);
    if (!position) return;
    this.dust.emit(position, {
      count,
      radius: atTip ? 2.8 : 1.6,
      speed: 3 + intensity * 4,
      upward: 1.5 + intensity * 2,
      size: atTip ? 4.5 + intensity * 2.5 : 2 + intensity,
      growth: atTip ? 10 + intensity * 4 : 6 + intensity * 3,
      lifetime: 3.2,
      opacity: 0.18 + intensity * 0.12,
    });
  }

  updateDust(dt) {
    if (!this.dust || dt <= 0) return;
    const animationPhase = this.mode === 'liftoff' || this.mode === 'touchdown';
    const poweredPhase = animationPhase || this.mode === 'flying' || this.mode === 'powerdown';
    if (!poweredPhase) {
      this.dustEmission = [0, 0];
      return;
    }
    const altitude = animationPhase ? 0 : this.altitudeAboveGround();
    if (!animationPhase && altitude > ORNITHOPTER_DUST_HEIGHT) {
      this.dustEmission = [0, 0];
      return;
    }
    let intensity = animationPhase ? 1 : 1 - clamp01(altitude / ORNITHOPTER_DUST_HEIGHT);
    if (this.mode === 'powerdown') {
      const duration = this.actions.powerdown.getClip().duration;
      intensity *= 1 - clamp01(this.elapsed / duration);
    }
    if (intensity <= 0) {
      this.dustEmission = [0, 0];
      return;
    }

    // Rotor wash is restricted to both wings, close to the sand. Each wing has
    // its own fractional accumulator so a low emission rate cannot starve one
    // side or give all of the particles to the right wing.
    const emissionRate = (12 + 32 * intensity) * 0.5;
    for (let side = 0; side < 2; side += 1) {
      this.dustEmission[side] += dt * emissionRate;
      const count = Math.floor(this.dustEmission[side]);
      if (count < 1) continue;
      this.dustEmission[side] -= count;
      const tipCount = Math.ceil(count * 0.6);
      this.emitWingDust(side, count - tipCount, false, intensity);
      this.emitWingDust(side, tipCount, true, intensity);
    }
  }

  update(dt, controls = {}) {
    dt = Math.max(0, dt);
    const event = this.updateVehicle(dt, controls);
    this.updateDust(dt);
    return event;
  }

  updateVehicle(dt, controls) {
    dt = Math.max(0, dt);
    if (this.mode === 'parked') {
      this.restOnSurface();
      return null;
    }
    if (this.mode === 'touchdown' && this.landingPending) {
      this.updateLandingWait(dt);
      return null;
    }
    if (this.mode !== 'flying') this.mixer.update(dt);

    if (this.mode === 'starting') {
      this.elapsed += dt;
      this.position.y = this.takeoffGround;
      this.pitch = this.takeoffPitch;
      this.roll = this.takeoffRoll;
      this.syncTransform();
      this.updateCollider();
      if (this.elapsed < START_DURATION - STAGE_EPSILON) return null;
      this.mode = 'liftoff';
      this.elapsed = 0;
      this.playAction('liftoff', THREE.LoopOnce);
      this.syncTransform();
      this.updateCollider();
      return 'liftoff';
    }

    if (this.mode === 'liftoff') {
      const previousBounds = this.getFlightBounds();
      const previousPosition = this.position.clone();
      this.elapsed += dt;
      const progress = clamp01(this.elapsed / LIFTOFF_DURATION);
      this.position.y = this.takeoffGround + TAKEOFF_ALTITUDE * smoothStep(progress);
      // Level both axes throughout liftoff. The flight clip starts from a
      // level aircraft, so there is no takeoff tilt left to snap out at handoff.
      const leveling = smoothStep(progress);
      this.pitch = THREE.MathUtils.lerp(this.takeoffPitch, 0, leveling);
      this.roll = THREE.MathUtils.lerp(this.takeoffRoll, 0, leveling);
      this.syncTransform();
      this.updateCollider();
      this.resolveFlightCollisions(previousBounds, previousPosition);
      if (progress < 1 - STAGE_EPSILON) return null;
      // Do not let a long startup clip overlap the flight loop. The liftoff
      // pose holds at its endpoint until the startup sound has finished.
      if (this.audio?.isPlaying('start')) return null;
      this.mode = 'flying';
      this.flightTime = 0;
      this.pitch = 0;
      this.roll = 0;
      // The smoothstep liftoff ends with zero derivative. Hand off with the
      // same velocity instead of injecting an artificial 1.5-unit/s impulse.
      this.velocity.set(0, 0, 0);
      this.angularVelocity.set(0, 0, 0);
      this.playAction('flying', THREE.LoopRepeat);
      this.audio?.play('flight', { loop: true, playbackRate: 1 });
      this.syncTransform();
      this.updateCollider();
      return 'took-off';
    }

    if (this.mode === 'flying') {
      this.flightTime += dt;
      this.updateFlight(dt, controls);
      // Motion changes the wing animation only; the flight audio always stays
      // at its original 1× rate so its pitch and duration remain unchanged.
      const rate = this.flightAnimationRate();
      this.mixer.update(dt * rate);
      this.syncTransform();
      this.updateCollider();
      return null;
    }

    if (this.mode === 'touchdown') {
      // The flare retains and brakes horizontal momentum instead of snapping
      // the aircraft sideways to its landing position on the request frame.
      this.applyLandingBrake(dt, true);
      this.elapsed += dt;
      const previousBounds = this.getFlightBounds();
      const previousPosition = this.position.clone();
      const progress = clamp01(this.elapsed / this.actions.touchdown.getClip().duration);
      const eased = smoothStep(progress);
      this.position.y = THREE.MathUtils.lerp(
        this.landingFromY, this.landingGround, eased,
      );
      this.pitch = THREE.MathUtils.lerp(this.landingFromPitch, this.landingPitch, eased);
      this.roll = THREE.MathUtils.lerp(this.landingFromRoll, this.landingRoll, eased);
      this.syncTransform();
      this.updateCollider();
      this.resolveFlightCollisions(previousBounds, previousPosition);
      if (progress < 1 - STAGE_EPSILON) return null;
      // Power-down follows touchdown immediately. The landing clip may still
      // be playing; the final ready event below waits for both it and this
      // animation before releasing the player from the cockpit.
      this.mode = 'powerdown';
      this.elapsed = 0;
      this.restOnSurface();
      this.playAction('powerdown', THREE.LoopOnce);
      this.syncTransform();
      this.updateCollider();
      return 'landed';
    }

    this.elapsed += dt;
    const progress = clamp01(this.elapsed / this.actions.powerdown.getClip().duration);
    this.restOnSurface();
    if (progress < 1 - STAGE_EPSILON) return null;
    // Landing audio can outlast power-down. Hold the final pose and keep the
    // cockpit active until both the animation and the clip have completed.
    if (this.audio?.isPlaying('landing')) {
      this.elapsed = this.actions.powerdown.getClip().duration;
      this.restOnSurface();
      this.syncTransform();
      this.updateCollider();
      return null;
    }
    this.audio?.stop();
    this.mode = 'parked';
    this.playAction('start', THREE.LoopOnce);
    this.mixer.update(0);
    this.actions.start.paused = true;
    this.restOnSurface();
    return 'ready';
  }
}
