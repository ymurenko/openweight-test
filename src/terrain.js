import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';

export const WORLD_SIZE = 520;
export const PLAY_AREA = 220;

const duneNoise = createNoise2D(seededRandom(1184));
const detailNoise = createNoise2D(seededRandom(991));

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

// The same height function is used for the mesh, the player, and the scenery.
export function heightAt(x, z) {
  const broadDunes = Math.sin(x * 0.038) * 2.4
    + Math.cos(z * 0.047) * 2
    + Math.sin((x + z) * 0.021) * 1.5
    + Math.sin(x * 0.009) * 3.5
    + Math.cos(z * 0.011) * 4;
  const smallDunes = Math.sin(x * 0.11 + Math.sin(z * 0.035) * 2) * 0.65
    + Math.cos(z * 0.13 + x * 0.025) * 0.45;
  const simplexDunes = duneNoise(x * 0.018, z * 0.018) * 2.8
    + duneNoise(x * 0.045 + 17, z * 0.045 - 11) * 0.9;
  const surfaceDetail = detailNoise(x * 0.22, z * 0.22) * 0.16;
  return broadDunes + smallDunes + simplexDunes + surfaceDetail
    + (valueNoise(x * 0.045, z * 0.045) - 0.5) * 2.2;
}

export function createTerrain(textures = {}) {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 180, 180);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const lowSand = new THREE.Color(0xb87548);
  const highSand = new THREE.Color(0xe5ad78);

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const height = heightAt(x, z);
    positions.setY(index, height);
    const color = lowSand.clone().lerp(highSand, THREE.MathUtils.clamp((height + 9) / 20, 0, 1));
    colors.push(color.r, color.g, color.b);
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.map,
    bumpMap: textures.bumpMap,
    bumpScale: 0.16,
    roughness: 0.96,
    metalness: 0,
  });
  const terrain = new THREE.Mesh(geometry, material);
  terrain.receiveShadow = true;
  return terrain;
}

export function createDistantTerrain() {
  const geometry = new THREE.PlaneGeometry(1800, 1800, 100, 100);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const low = new THREE.Color(0x8e5944);
  const high = new THREE.Color(0xd18a5c);

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const distance = Math.hypot(x, z);
    const blend = THREE.MathUtils.smoothstep(distance, 220, 650);
    const farHeight = Math.sin(x * 0.008) * 10
      + Math.cos(z * 0.01) * 12
      + Math.sin((x - z) * 0.005) * 16 + 6
      + duneNoise(x * 0.006, z * 0.006) * 8;
    const height = THREE.MathUtils.lerp(heightAt(x, z) - 0.7, farHeight, blend);
    positions.setY(index, height);
    const color = low.clone().lerp(high, THREE.MathUtils.clamp((height + 15) / 45, 0, 1));
    colors.push(color.r, color.g, color.b);
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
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

export function createRockGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const distortion = 1
      + Math.sin(x * 12.7 + y * 17.3 + z * 9.1) * 0.12
      + Math.sin(x * 31.1 - z * 23.7) * 0.05;
    positions.setXYZ(index, x * distortion, y * distortion, z * distortion);
  }
  geometry.computeVertexNormals();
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
