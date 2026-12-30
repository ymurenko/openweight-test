import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { heightAt } from './terrain.js';

export const HARVESTER_MODEL_URL = '/assets/spice-harvester/scene.gltf';
export const HARVESTER_LENGTH = 42;
export const HARVESTER_SITE = Object.freeze({
  x: -190,
  z: 70,
  yaw: -0.65,
  pitch: -0.09,
  roll: 0.16,
  bury: 1.4,
});

function normalizedBounds(model) {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  if (bounds.isEmpty()) throw new Error('Spice harvester model has no measurable bounds');
  return bounds;
}

// The source is a long X-axis vehicle. Center it in X/Z and put its lowest
// point at Y=0 so terrain placement and the crash tilt share one origin.
export function normalizeHarvesterModel(source) {
  const model = new THREE.Group();
  model.name = 'spice-harvester-gltf';
  model.add(source);
  const initialBounds = normalizedBounds(model);
  const initialSize = initialBounds.getSize(new THREE.Vector3());
  if (!Number.isFinite(initialSize.x) || initialSize.x <= 0) {
    throw new Error('Spice harvester model has no measurable length');
  }

  model.scale.setScalar(HARVESTER_LENGTH / initialSize.x);
  const scaledBounds = normalizedBounds(model);
  const center = scaledBounds.getCenter(new THREE.Vector3());
  model.position.x = -center.x;
  model.position.z = -center.z;
  model.position.y = -scaledBounds.min.y;
  normalizedBounds(model);
  return model;
}

export async function loadHarvesterModel(url = HARVESTER_MODEL_URL) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return normalizeHarvesterModel(gltf.scene);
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

// A single oriented box hull keeps the large landmark solid without sending
// hundreds of thousands of visual triangles through the player collision loop.
export function makeHarvesterHull(matrix, bounds) {
  const { min, max } = bounds;
  const corners = [
    [min.x, min.y, min.z], [max.x, min.y, min.z],
    [max.x, max.y, min.z], [min.x, max.y, min.z],
    [min.x, min.y, max.z], [max.x, min.y, max.z],
    [max.x, max.y, max.z], [min.x, max.y, max.z],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(matrix));
  const faces = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2],
    [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5],
  ];
  const box = new THREE.Box3().setFromPoints(corners);
  const triangles = [];
  for (const face of faces) {
    for (const corner of face) triangles.push(corners[corner].x, corners[corner].y, corners[corner].z);
  }
  return {
    minX: box.min.x,
    maxX: box.max.x,
    minY: box.min.y,
    maxY: box.max.y,
    minZ: box.min.z,
    maxZ: box.max.z,
    solid: true,
    solidPolygon: convexHull2D(corners),
    triangles,
  };
}

export function createCrashedHarvester(template, {
  site = HARVESTER_SITE,
  heightAt: sampleHeight = heightAt,
} = {}) {
  if (!template) throw new Error('A loaded spice harvester model is required');
  const group = new THREE.Group();
  group.name = 'crashed-spice-harvester';
  group.rotation.order = 'YXZ';
  const model = template.clone(true);
  model.name = 'crashed-spice-harvester-model';
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
  });
  group.add(model);

  // Measure before applying the world placement so the hull uses the same
  // local bounds as the visible model, including its normalization transform.
  group.updateMatrixWorld(true);
  const localBounds = normalizedBounds(model);
  const ground = sampleHeight(site.x, site.z);
  group.position.set(site.x, ground - (site.bury ?? 1.4), site.z);
  group.rotation.set(site.pitch ?? 0, site.yaw ?? 0, site.roll ?? 0);
  group.updateMatrixWorld(true);

  const hull = makeHarvesterHull(group.matrixWorld, localBounds);
  group.userData.landmark = 'crashed-spice-harvester';
  return { group, colliders: [hull] };
}
