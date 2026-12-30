import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { HARVESTER_SITE } from './sites.js';

export const WORLD_SIZE = 1560;
export const PLAY_AREA = 660;
// Preserve the original near-field vertex spacing after the threefold expansion.
const TERRAIN_SEGMENTS = 720;
const TERRAIN_STEP = WORLD_SIZE / TERRAIN_SEGMENTS;

let terrainHeightGrid = null;

const duneNoise = createNoise2D(seededRandom(1184));
const detailNoise = createNoise2D(seededRandom(991));

// Broad, low ridges give the non-mountain horizon a different silhouette.
// Length and width are half-extents; angle rotates the ridge in the XZ plane.
const DISTANT_DUNES = [
  { x: 1180, z: -120, length: 520, width: 240, height: 38, angle: Math.PI / 2 },
  { x: -1180, z: 160, length: 560, width: 260, height: 34, angle: Math.PI / 2 },
  { x: 180, z: 1200, length: 620, width: 250, height: 44, angle: 0 },
  { x: 1100, z: 1050, length: 430, width: 210, height: 30, angle: Math.PI / 4 },
  { x: -1000, z: 1000, length: 480, width: 230, height: 36, angle: -Math.PI / 4 },
];

export function distantDuneHeightAt(x, z) {
  let height = 0;
  for (const dune of DISTANT_DUNES) {
    const cosine = Math.cos(dune.angle);
    const sine = Math.sin(dune.angle);
    const dx = x - dune.x;
    const dz = z - dune.z;
    const along = (dx * cosine + dz * sine) / dune.length;
    const across = (-dx * sine + dz * cosine) / dune.width;
    if (Math.abs(along) >= 1 || Math.abs(across) >= 1) continue;
    const envelope = (1 - across * across) ** 2;
    const profile = windDuneProfile((along + 1) / 2);
    height = Math.max(height, dune.height * profile * envelope);
  }
  return height;
}

function hash(x, y) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function smooth(value) {
  return value * value * (3 - 2 * value);
}

function valueNoise(x, y) {
  const xFloor = Math.floor(x);
  const yFloor = Math.floor(y);
  const xFraction = smooth(x - xFloor);
  const yFraction = smooth(y - yFloor);
  const top = hash(xFloor, yFloor) * (1 - xFraction)
    + hash(xFloor + 1, yFloor) * xFraction;
  const bottom = hash(xFloor, yFloor + 1) * (1 - xFraction)
    + hash(xFloor + 1, yFloor + 1) * xFraction;
  return top * (1 - yFraction) + bottom * yFraction;
}

// A smooth, asymmetric profile: a long windward rise and a short lee face.
export function windDuneProfile(phase) {
  const cycle = phase - Math.floor(phase);
  const windwardEnd = 0.72;
  if (cycle < windwardEnd) return smooth(cycle / windwardEnd);
  return 1 - smooth((cycle - windwardEnd) / (1 - windwardEnd));
}

const HARVESTER_DUNE = Object.freeze({
  start: -70,
  crest: -28,
  end: -19,
  height: 6,
  width: 18,
});

// A broad, asymmetric dune replaces the former rock steps behind the harvester.
// Its local coordinates follow the vehicle's rear axis, and it ends before the
// harvester's origin so the landmark keeps its original terrain placement.
export function harvesterDuneHeightAt(x, z) {
  const dx = x - HARVESTER_SITE.x;
  const dz = z - HARVESTER_SITE.z;
  const cosine = Math.cos(HARVESTER_SITE.yaw);
  const sine = Math.sin(HARVESTER_SITE.yaw);
  const localX = cosine * dx - sine * dz;
  const localZ = sine * dx + cosine * dz;
  const { start, crest, end, height, width } = HARVESTER_DUNE;
  if (localX <= start || localX >= end || Math.abs(localZ) >= width) return 0;

  const along = localX < crest
    ? smooth(THREE.MathUtils.clamp((localX - start) / (crest - start), 0, 1))
    : 1 - smooth(THREE.MathUtils.clamp((localX - crest) / (end - crest), 0, 1));
  const across = 1 - (localZ / width) ** 2;
  return height * along * across * across;
}

// The raw height function is sampled at the terrain mesh vertices.
function rawHeightAt(x, z) {
  // Wind travels along (0.8, 0.6); across is perpendicular to it.
  const along = x * 0.8 + z * 0.6;
  const across = -x * 0.6 + z * 0.8;
  const warp = duneNoise(x * 0.008, z * 0.008) * 18
    + duneNoise(x * 0.026 + 17, z * 0.026 - 11) * 4;
  const primaryPhase = (along + warp) * 0.034 + across * 0.0015;
  const primaryAmplitude = 4.4 + duneNoise(x * 0.011 - 9, z * 0.011 + 23) * 1.3;
  const primary = windDuneProfile(primaryPhase) * primaryAmplitude;
  const secondaryPhase = (along * 0.57 - across * 0.82 + warp * 0.35) * 0.071;
  const secondary = windDuneProfile(secondaryPhase) * 0.72;
  const broadDunes = Math.sin(x * 0.009) * 1.4
    + Math.cos(z * 0.011) * 1.6
    + Math.sin((x + z) * 0.021) * 0.65;
  const smallDunes = Math.sin(along * 0.11 + Math.sin(across * 0.035) * 2) * 0.22
    + Math.cos(across * 0.13 + x * 0.025) * 0.16;
  const surfaceDetail = detailNoise(x * 0.22, z * 0.22) * 0.08;
  return primary + secondary + broadDunes + smallDunes + surfaceDetail
    + (valueNoise(x * 0.045, z * 0.045) - 0.5) * 0.35
    - arroyoDepthAt(x, z) + harvesterDuneHeightAt(x, z);
}

// Two shallow, winding channels give the landscape readable routes and landmarks.
export function arroyoDepthAt(x, z) {
  const westCenter = 48 + Math.sin(z * 0.017) * 14 + z * 0.06;
  const westDistance = Math.abs(x - westCenter);
  const west = 1 - smooth(THREE.MathUtils.clamp(westDistance / 7, 0, 1));
  const northCenter = -64 + Math.sin(x * 0.015) * 18;
  const northDistance = Math.abs(z - northCenter);
  const north = 1 - smooth(THREE.MathUtils.clamp(northDistance / 6, 0, 1));
  return Math.min(2.2, west * 1.65 + north * 1.45);
}

function getTerrainHeightGrid() {
  if (terrainHeightGrid) return terrainHeightGrid;
  const rowSize = TERRAIN_SEGMENTS + 1;
  terrainHeightGrid = new Float64Array(rowSize * rowSize);
  const half = WORLD_SIZE / 2;
  for (let row = 0; row <= TERRAIN_SEGMENTS; row += 1) {
    const z = -half + row * TERRAIN_STEP;
    for (let column = 0; column <= TERRAIN_SEGMENTS; column += 1) {
      const x = -half + column * TERRAIN_STEP;
      terrainHeightGrid[row * rowSize + column] = rawHeightAt(x, z);
    }
  }
  return terrainHeightGrid;
}

// Match the rendered triangle mesh, not just the continuous noise function.
// This keeps the player, scenery, and worm markers on the visible sand surface.
export function heightAt(x, z) {
  const half = WORLD_SIZE / 2;
  if (x < -half || x > half || z < -half || z > half) return rawHeightAt(x, z);

  const grid = getTerrainHeightGrid();
  const rowSize = TERRAIN_SEGMENTS + 1;
  const gridX = THREE.MathUtils.clamp((x + half) / TERRAIN_STEP, 0, TERRAIN_SEGMENTS);
  const gridZ = THREE.MathUtils.clamp((z + half) / TERRAIN_STEP, 0, TERRAIN_SEGMENTS);
  const column = Math.min(Math.floor(gridX), TERRAIN_SEGMENTS - 1);
  const row = Math.min(Math.floor(gridZ), TERRAIN_SEGMENTS - 1);
  const u = gridX - column;
  const v = gridZ - row;
  const a = grid[row * rowSize + column];
  const b = grid[(row + 1) * rowSize + column];
  const c = grid[(row + 1) * rowSize + column + 1];
  const d = grid[row * rowSize + column + 1];

  if (u + v <= 1) return a + (d - a) * u + (b - a) * v;
  return b * (1 - u) + c * (u + v - 1) + d * (1 - v);
}

export function createTerrain(textures = {}) {
  // Extra near-field resolution keeps the slip faces and small dunes readable.
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;

  for (let index = 0; index < positions.count; index += 1) {
    positions.setY(index, rawHeightAt(positions.getX(index), positions.getZ(index)));
  }
  geometry.computeVertexNormals();

  const colors = [];
  const lowSand = new THREE.Color(0xa86c45);
  const highSand = new THREE.Color(0xe8b27c);
  const troughSand = new THREE.Color(0x8f5538);
  const color = new THREE.Color();
  const normals = geometry.attributes.normal;
  for (let index = 0; index < positions.count; index += 1) {
    const height = positions.getY(index);
    const slope = 1 - normals.getY(index);
    color.copy(lowSand).lerp(highSand, THREE.MathUtils.clamp((height + 5) / 18, 0, 1));
    color.lerp(troughSand, THREE.MathUtils.clamp(slope * 0.65, 0, 0.28));
    colors.push(color.r, color.g, color.b);
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.map ?? null,
    bumpMap: textures.bumpMap ?? null,
    bumpScale: 0.2,
    roughness: 0.98,
    metalness: 0,
  });
  const terrain = new THREE.Mesh(geometry, material);
  terrain.receiveShadow = true;
  return terrain;
}

export function createDistantTerrain() {
  // Keep the detailed playable mesh as the only surface inside its square.
  // A regular plane would overlap it and poke through valleys between vertices.
  // Keep a broad surrounding ring beyond the expanded detailed terrain.
  const outerHalf = 1800;
  const innerHalf = WORLD_SIZE / 2;
  const segmentCount = 160;
  const step = (outerHalf * 2) / segmentCount;
  const coordinates = [];
  for (let index = 0; index <= segmentCount; index += 1) {
    coordinates.push(-outerHalf + index * step);
  }
  // Match every detailed terrain vertex along the cutout edges. Coarse
  // interpolation here would otherwise crack or clip against the near mesh.
  for (let index = 0; index <= TERRAIN_SEGMENTS; index += 1) {
    coordinates.push(-innerHalf + index * TERRAIN_STEP);
  }
  coordinates.sort((first, second) => first - second);
  const uniqueCoordinates = coordinates.filter((value, index) => index === 0
    || Math.abs(value - coordinates[index - 1]) > 1e-6);
  const rowSize = uniqueCoordinates.length;
  const positions = [];
  const colors = [];
  const indices = [];
  const low = new THREE.Color(0x8e5944);
  const high = new THREE.Color(0xd18a5c);

  for (const z of uniqueCoordinates) {
    for (const x of uniqueCoordinates) {
      const edgeDistance = Math.max(Math.abs(x), Math.abs(z)) - innerHalf;
      const blend = THREE.MathUtils.smoothstep(edgeDistance, 0, 390);
      const farPhase = (x * 0.8 + z * 0.6) * 0.009
        + duneNoise(x * 0.004, z * 0.004) * 2.5;
      const farDunes = windDuneProfile(farPhase) * 22;
      const farHeight = farDunes + distantDuneHeightAt(x, z) + Math.sin(x * 0.008) * 5
        + Math.cos(z * 0.01) * 6 + duneNoise(x * 0.006, z * 0.006) * 5 + 4;
      const height = THREE.MathUtils.lerp(heightAt(x, z), farHeight, blend);
      positions.push(x, height, z);
      const color = low.clone().lerp(high, THREE.MathUtils.clamp((height + 15) / 45, 0, 1));
      colors.push(color.r, color.g, color.b);
    }
  }

  for (let row = 0; row < rowSize - 1; row += 1) {
    const z0 = uniqueCoordinates[row];
    const z1 = uniqueCoordinates[row + 1];
    for (let column = 0; column < rowSize - 1; column += 1) {
      const x0 = uniqueCoordinates[column];
      const x1 = uniqueCoordinates[column + 1];
      const insideX = x0 >= -innerHalf && x1 <= innerHalf;
      const insideZ = z0 >= -innerHalf && z1 <= innerHalf;
      if (insideX && insideZ) continue;
      const a = row * rowSize + column;
      const b = (row + 1) * rowSize + column;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  const terrain = new THREE.Mesh(geometry, material);
  terrain.receiveShadow = false;
  return terrain;
}

export function createRockGeometry(variant = 0) {
  const type = variant % 3;
  const geometry = type === 1
    ? new THREE.DodecahedronGeometry(1, 0)
    : type === 2
      ? new THREE.CylinderGeometry(0.55, 1, 1.8, 5, 1, false)
      : new THREE.IcosahedronGeometry(1, 1);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const distortion = 1
      + Math.sin(x * 12.7 + y * 17.3 + z * 9.1) * 0.16
      + Math.sin(x * 31.1 - z * 23.7) * 0.07;
    const slab = type === 1 ? 0.62 : 1;
    positions.setXYZ(index, x * distortion, y * distortion * slab, z * distortion);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.name = ['angular-boulder', 'flattened-slab', 'tapered-shard'][type];
  return geometry;
}

export function seededRandom(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
