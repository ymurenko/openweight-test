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

// All near-field dunes and their ripple normals share this prevailing wind.
// The windward slope rises along +WIND_DIRECTION; the slip face looks downwind.
export const WIND_DIRECTION = Object.freeze({ x: 0.8, z: 0.6 });
export const SAND_BASE_COLOR = 0xb29a78;
const DEGREE = Math.PI / 180;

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

// A smooth, asymmetric profile is retained for the distant decorative ridges.
// The playable field below uses a piecewise profile with a real crest crease.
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

// A continuous, warped dune field replaces the old repeating low ridges.
// Broad noise bends crests into crescents and merges while preserving one wind.
export function duneFieldHeightAt(x, z) {
  const along = x * WIND_DIRECTION.x + z * WIND_DIRECTION.z;
  const across = -x * WIND_DIRECTION.z + z * WIND_DIRECTION.x;
  // Warp the crest coordinate at several scales. This bends and occasionally
  // merges crests without changing the single prevailing wind direction.
  const warp = duneNoise(x * 0.002, z * 0.002) * 35
    + duneNoise(x * 0.006 + 17, z * 0.006 - 11) * 12
    + Math.sin(across * 0.009 + duneNoise(x * 0.0015, z * 0.0015) * 3) * 65
    + Math.cos(along * 0.004 - across * 0.003) * 20;
  const amplitudeNoise = duneNoise(x * 0.0015 - 19, z * 0.0015 + 37) * 0.5 + 0.5;
  const flatNoise = duneNoise(x * 0.001 + 51, z * 0.001 - 23) * 0.5 + 0.5;
  const amplitude = 8 + amplitudeNoise * 32 + flatNoise * 6;
  const wavelength = 240;
  const leeLength = amplitude / Math.tan(33 * DEGREE);
  const phase = (along + warp) / wavelength + across * 0.0004;
  const cycle = phase - Math.floor(phase);
  const windwardEnd = THREE.MathUtils.clamp(1 - leeLength / wavelength, 0.68, 0.82);
  let profile;
  if (cycle < windwardEnd) {
    // A gently convex windward rise with a non-zero derivative at the crest.
    profile = (cycle / windwardEnd) ** 1.12;
  } else {
    // The linear lee face meets the rise at a knife-edge angle of repose.
    profile = 1 - (cycle - windwardEnd) / (1 - windwardEnd);
  }
  return amplitude * profile;
}

// The raw height function is sampled at the terrain mesh vertices.
function rawHeightAt(x, z) {
  const base = 1.1
    + duneNoise(x * 0.004, z * 0.004) * 1.5
    + duneNoise(x * 0.017 + 7, z * 0.017 - 9) * 0.25
    + (valueNoise(x * 0.045, z * 0.045) - 0.5) * 0.2
    + detailNoise(x * 0.04, z * 0.04) * 0.08;
  return base + duneFieldHeightAt(x, z)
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
  // Extra near-field resolution keeps the large dunes and slip faces readable.
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;

  // Sample the same cached grid used by gameplay. Besides avoiding duplicate
  // work, this guarantees that the visible triangles and heightAt() agree.
  for (let index = 0; index < positions.count; index += 1) {
    positions.setY(index, heightAt(positions.getX(index), positions.getZ(index)));
  }
  geometry.computeVertexNormals();

  const colors = [];
  const lowSand = new THREE.Color(SAND_BASE_COLOR);
  const highSand = new THREE.Color(0xe2cda6);
  const troughSand = new THREE.Color(0x8b7965);
  const patchSand = new THREE.Color(0xd8c7a8);
  const coolSand = new THREE.Color(0xb9b09c);
  const color = new THREE.Color();
  const normals = geometry.attributes.normal;
  for (let index = 0; index < positions.count; index += 1) {
    const height = positions.getY(index);
    const slope = 1 - normals.getY(index);
    const x = positions.getX(index);
    const z = positions.getZ(index);
    // Vertex-scale patches supplement the tiling texture, so neighboring dunes
    // do not all receive exactly the same color pattern.
    const patch = duneNoise(x * 0.006 + 11, z * 0.006 - 7) * 0.5 + 0.5;
    const finePatch = duneNoise(x * 0.025 - 13, z * 0.025 + 19) * 0.5 + 0.5;
    color.copy(lowSand).lerp(highSand, THREE.MathUtils.clamp((height + 4) / 35, 0, 1));
    color.lerp(troughSand, THREE.MathUtils.clamp(slope * 1.8, 0, 0.35));
    color.lerp(patchSand, patch * 0.2 + finePatch * 0.05);
    color.lerp(coolSand, (1 - patch) * 0.08);
    colors.push(color.r, color.g, color.b);
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.map ?? null,
    normalMap: textures.normalMap ?? null,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.98,
    metalness: 0,
  });
  const hasFlatPatches = Boolean(textures.flatPatchMap);
  if (hasFlatPatches) material.defines = { USE_FLAT_PATCH_MAP: '' };
  if (textures.normalMap || hasFlatPatches) {
    material.onBeforeCompile = (shader) => {
      if (hasFlatPatches) shader.uniforms.flatPatchMap = { value: textures.flatPatchMap };
      // Pass world-space data so surface detail can be masked by slope without
      // changing the terrain geometry or the collision sampler.
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSandWorldNormal;\nvarying vec3 vSandWorldPosition;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvSandWorldNormal = normalize(mat3(modelMatrix) * objectNormal);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSandWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vSandWorldNormal;
varying vec3 vSandWorldPosition;
#ifdef USE_FLAT_PATCH_MAP
uniform sampler2D flatPatchMap;
#endif`)
        .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_FLAT_PATCH_MAP
  // Only nearly level inter-dune ground receives the broader patch modulation.
  // The dune map and its fine grain remain unchanged on sloping surfaces.
  vec3 sandFlatNormal = normalize(vSandWorldNormal);
  float sandFlatMask = 1.0 - smoothstep(0.015, 0.07, 1.0 - sandFlatNormal.y);
  vec3 sandPatchA = texture2D(flatPatchMap, vSandWorldPosition.xz * 0.006).rgb;
  vec3 sandPatchB = texture2D(flatPatchMap, vSandWorldPosition.xz * 0.017 + vec2(0.37, 0.61)).rgb;
  vec3 sandPatches = mix(sandPatchA, sandPatchB, 0.22);
  diffuseColor.rgb *= mix(vec3(1.0), 0.5 + sandPatches, sandFlatMask * 0.95);
#endif`);
      if (textures.normalMap) {
        // The normal map is view-space after Three.js applies its tangent frame.
        // Only downwind, steep slip faces lose the ripple perturbation.
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 sandWorldNormal = normalize(vSandWorldNormal);
  float sandLeeFacing = dot(sandWorldNormal.xz, vec2(0.8, 0.6));
  float sandSteep = smoothstep(0.12, 0.30, 1.0 - abs(sandWorldNormal.y));
  float sandRippleMask = 1.0 - smoothstep(0.05, 0.35, sandLeeFacing) * sandSteep;
  normal = normalize(mix(normal, nonPerturbedNormal, 1.0 - sandRippleMask));
#endif`);
      }
    };
    material.customProgramCacheKey = () => 'arrakis-sand-flat-patches-v4';
  }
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
  const low = new THREE.Color(0xa28b70);
  const high = new THREE.Color(0xd9c29c);
  const patchColor = new THREE.Color(0xd4c3a4);

  for (const z of uniqueCoordinates) {
    for (const x of uniqueCoordinates) {
      const edgeDistance = Math.max(Math.abs(x), Math.abs(z)) - innerHalf;
      const blend = THREE.MathUtils.smoothstep(edgeDistance, 0, 390);
      // Use the same large-dune field beyond the playable mesh. The distant
      // landmarks add only a broad horizon silhouette, not a second ripple pattern.
      const farHeight = rawHeightAt(x, z) + distantDuneHeightAt(x, z)
        + Math.sin(x * 0.008) * 3 + Math.cos(z * 0.01) * 3
        + duneNoise(x * 0.006, z * 0.006) * 3;
      const height = THREE.MathUtils.lerp(heightAt(x, z), farHeight, blend);
      positions.push(x, height, z);
      const color = low.clone().lerp(high, THREE.MathUtils.clamp((height + 15) / 45, 0, 1));
      const patch = duneNoise(x * 0.006 + 11, z * 0.006 - 7) * 0.5 + 0.5;
      color.lerp(patchColor, patch * 0.16);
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
