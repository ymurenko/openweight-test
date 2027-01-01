import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { seededRandom, WORLD_SIZE } from './terrain.js';

// The player starts facing -Z, so the range is placed beyond the detailed terrain.
const MOUNTAIN_FRONT_OFFSET = 295;
const MOUNTAIN_FRONT_Z = -(WORLD_SIZE / 2) - MOUNTAIN_FRONT_OFFSET;
const MOUNTAIN_DEPTH = 360;
export const MOUNTAIN_RANGE = Object.freeze({
  width: 1800,
  depth: MOUNTAIN_DEPTH,
  centerZ: MOUNTAIN_FRONT_Z - MOUNTAIN_DEPTH / 2,
  frontZ: MOUNTAIN_FRONT_Z,
  backZ: MOUNTAIN_FRONT_Z - MOUNTAIN_DEPTH,
});

const rangeNoise = createNoise2D(seededRandom(6203));
const detailNoise = createNoise2D(seededRandom(6204));

function mountainHeightAt(x, z) {
  const depth = THREE.MathUtils.clamp(
    (z - MOUNTAIN_RANGE.frontZ) / (MOUNTAIN_RANGE.backZ - MOUNTAIN_RANGE.frontZ),
    0,
    1,
  );
  // The edges sit below the surrounding terrain, hiding the mesh joins.
  const envelope = Math.pow(Math.sin(Math.PI * depth), 0.72);
  const halfWidth = MOUNTAIN_RANGE.width / 2;
  const endTaper = Math.pow(Math.max(0, 1 - (x / halfWidth) ** 2), 0.7);
  const broad = rangeNoise(x * 0.003, depth * 2.4 + 4.2);
  const ridge = 1 - Math.abs(rangeNoise(x * 0.006, depth * 3.8 + 10));
  const detail = detailNoise(x * 0.018, depth * 8);
  // Vary the skyline along the range so peaks and saddles read separately.
  const peakVariation = 0.25
    + (rangeNoise(x * 0.004 + 19, 7.3) * 0.5 + 0.5) * 0.75;
  const massif = (75 + (broad * 0.5 + 0.5) * 105 + ridge * 70 + detail * 18)
    * peakVariation;
  // Peak and end modulation reduce the average height; this keeps the highest
  // peaks at roughly half of the previous silhouette.
  return -10 + envelope * endTaper * massif * 0.75;
}

export function createMountainRange({ layer = 0 } = {}) {
  const geometry = new THREE.PlaneGeometry(
    MOUNTAIN_RANGE.width,
    MOUNTAIN_RANGE.depth,
    240,
    48,
  );
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, MOUNTAIN_RANGE.centerZ);
  const positions = geometry.attributes.position;
  const colors = [];
  const lowSand = new THREE.Color(0xb29a78);
  const rock = new THREE.Color(0x8f7965);
  const highRock = new THREE.Color(0xd2b98f);
  const shadow = new THREE.Color(0x655d59);
  const haze = new THREE.Color(0xd8c3a5);
  const color = new THREE.Color();

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const height = mountainHeightAt(x, z);
    positions.setY(index, height);
    colors.push(0, 0, 0);
  }
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  for (let index = 0; index < positions.count; index += 1) {
    const height = positions.getY(index);
    const slope = 1 - normals.getY(index);
    const elevation = THREE.MathUtils.clamp((height + 10) / 115, 0, 1);
    color.copy(lowSand).lerp(rock, THREE.MathUtils.smoothstep(elevation, 0.08, 0.42));
    color.lerp(highRock, THREE.MathUtils.clamp(elevation * 0.72, 0, 0.72));
    color.lerp(shadow, THREE.MathUtils.clamp(slope * 0.9, 0, 0.42));
    color.lerp(haze, layer * 0.28);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (layer > 0) {
    // Rear ridges are taller and wider so they remain visible above the front
    // silhouette, then fade toward the warm atmospheric color.
    geometry.scale(1 + layer * 0.18, 1 + layer * 0.22, 1);
    geometry.translate(layer % 2 === 0 ? 120 : -120, 0, -layer * 280);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const mountains = new THREE.Mesh(geometry, material);
  mountains.name = layer === 0
    ? 'northern-desert-mountain-range'
    : `distant-mountain-range-${layer}`;
  mountains.castShadow = false;
  mountains.receiveShadow = false;
  return mountains;
}

export function createMountainLayers() {
  const group = new THREE.Group();
  group.name = 'layered-mountain-horizons';
  for (let layer = 0; layer < 3; layer += 1) group.add(createMountainRange({ layer }));
  return group;
}
