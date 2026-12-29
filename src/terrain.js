import * as THREE from 'three';

export const WORLD_SIZE = 220;
export const PLAY_AREA = 102;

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
    + Math.sin((x + z) * 0.021) * 1.5;
  const smallDunes = Math.sin(x * 0.11 + Math.sin(z * 0.035) * 2) * 0.65
    + Math.cos(z * 0.13 + x * 0.025) * 0.45;
  return broadDunes + smallDunes + (valueNoise(x * 0.045, z * 0.045) - 0.5) * 2.2;
}

export function createTerrain() {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 120, 120);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const lowSand = new THREE.Color(0xa96038);
  const highSand = new THREE.Color(0xe0a36a);

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const height = heightAt(x, z);
    positions.setY(index, height);
    const color = lowSand.clone().lerp(highSand, THREE.MathUtils.clamp((height + 5) / 12, 0, 1));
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
  terrain.receiveShadow = true;
  return terrain;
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
