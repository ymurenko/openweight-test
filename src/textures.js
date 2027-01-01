import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { seededRandom } from './terrain.js';

const rockNoise = createNoise2D(seededRandom(5519));

function makeTexture(canvas, colorSpace = THREE.SRGBColorSpace) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeBumpMap(texture) {
  const bumpMap = texture.clone();
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.needsUpdate = true;
  return bumpMap;
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function hash2(x, y, seed) {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263)
    + Math.imul(seed, 69069);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

// Periodic lattice noise keeps the broad generated patterns seamless when repeated.
// Unlike a single sine wave, several scales make soft, non-repeating-looking
// patches of color and broken patches of ripple detail.
function periodicNoise(x, y, period, seed) {
  const xFloor = Math.floor(x);
  const yFloor = Math.floor(y);
  const xFraction = x - xFloor;
  const yFraction = y - yFloor;
  const fadeX = xFraction * xFraction * (3 - 2 * xFraction);
  const fadeY = yFraction * yFraction * (3 - 2 * yFraction);
  const wrap = (value) => ((value % period) + period) % period;
  const x0 = wrap(xFloor);
  const y0 = wrap(yFloor);
  const x1 = wrap(xFloor + 1);
  const y1 = wrap(yFloor + 1);
  const top = hash2(x0, y0, seed) * (1 - fadeX)
    + hash2(x1, y0, seed) * fadeX;
  const bottom = hash2(x0, y1, seed) * (1 - fadeX)
    + hash2(x1, y1, seed) * fadeX;
  return top * (1 - fadeY) + bottom * fadeY;
}

function periodicFbm(u, v, basePeriod, octaves, seed) {
  let value = 0;
  let amplitude = 1;
  let amplitudeTotal = 0;
  let period = basePeriod;
  for (let octave = 0; octave < octaves; octave += 1) {
    const noise = periodicNoise(u * period, v * period, period, seed + octave * 37);
    value += (noise * 2 - 1) * amplitude;
    amplitudeTotal += amplitude;
    amplitude *= 0.5;
    period *= 2;
  }
  return value / amplitudeTotal;
}

function smoothstep(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createSandTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const random = seededRandom(991);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      // Broad mottling, smaller patches, and individual grains are deliberately
      // low contrast. Sparse flecks suggest mineral grains without a hatch pattern.
      const broad = periodicFbm(u, v, 3, 5, 101);
      const medium = periodicFbm(u, v, 12, 3, 202);
      const warmth = periodicFbm(u, v, 2, 3, 303);
      const fleckRandom = random();
      const fleck = fleckRandom > 0.997 ? -12 : fleckRandom < 0.002 ? 7 : 0;
      const value = broad * 4.2 + medium * 1.6 + (random() - 0.5) * 3.2 + fleck;
      image.data[offset] = clampByte(235 + value + warmth * 1.5);
      image.data[offset + 1] = clampByte(224 + value * 0.92);
      image.data[offset + 2] = clampByte(201 + value * 0.78 - warmth * 0.8);
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);

  // Fine ripples are shading detail, not geometry. Their phase follows the
  // prevailing wind, but warping and patch masks break up continuous lines.
  // Integer frequencies keep the ripple phase periodic at the canvas edges.
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const normalContext = normalCanvas.getContext('2d');
  const normalImage = normalContext.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const tau = Math.PI * 2;
  const normalRandom = seededRandom(1991);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const warp = periodicFbm(u, v, 3, 4, 404) * 7.5
        + periodicFbm(u, v, 9, 3, 505) * 2;
      // 36/-27 is 45 cycles along the wind projection (0.8, -0.6).
      // Larger phase warping and sparse masks prevent continuous hatch lines.
      const phase = tau * (36 * u - 27 * v) + warp;
      const patch = periodicFbm(u, v, 3, 4, 606) * 0.5 + 0.5;
      const rippleStrength = smoothstep(0.38, 0.78, patch);
      const ripple = Math.sin(phase) * rippleStrength * 0.5;
      heights[y * size + x] = ripple + (normalRandom() - 0.5) * 0.08;
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const left = heights[y * size + ((x + size - 1) % size)];
      const right = heights[y * size + ((x + 1) % size)];
      const up = heights[((y + size - 1) % size) * size + x];
      const down = heights[((y + 1) % size) * size + x];
      // Keep the perturbation subtle: sand should read as grains, not stripes.
      const nx = -(right - left) * 0.32;
      const ny = -(down - up) * 0.32;
      const length = Math.hypot(nx, ny, 1);
      normalImage.data[offset] = clampByte((nx / length * 0.5 + 0.5) * 255);
      normalImage.data[offset + 1] = clampByte((ny / length * 0.5 + 0.5) * 255);
      normalImage.data[offset + 2] = clampByte((1 / length * 0.5 + 0.5) * 255);
      normalImage.data[offset + 3] = 255;
    }
  }
  normalContext.putImageData(normalImage, 0, 0);

  // Color and normal maps tile at different physical scales. This avoids a
  // visible combined repeat while keeping grains fine enough at ground level.
  const map = makeTexture(canvas);
  map.repeat.set(40, 40);
  const normalMap = makeTexture(normalCanvas, THREE.NoColorSpace);
  normalMap.repeat.set(120, 120);

  // A separate modulation map is used only on nearly level ground. It is
  // centered around mid-gray in the shader so the dune color map stays intact.
  const flatCanvas = document.createElement('canvas');
  flatCanvas.width = size;
  flatCanvas.height = size;
  const flatContext = flatCanvas.getContext('2d');
  const flatImage = flatContext.createImageData(size, size);
  const flatRandom = seededRandom(2991);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      const broad = periodicFbm(u, v, 2, 5, 707);
      const medium = periodicFbm(u, v, 7, 4, 808);
      const fine = periodicFbm(u, v, 24, 2, 909);
      const warmth = periodicFbm(u, v, 3, 3, 1010);
      const value = broad * 42 + medium * 18 + fine * 6
        + (flatRandom() - 0.5) * 3;
      flatImage.data[offset] = clampByte(128 + value + warmth * 5);
      flatImage.data[offset + 1] = clampByte(128 + value * 0.92);
      flatImage.data[offset + 2] = clampByte(128 + value * 0.78 - warmth * 4);
      flatImage.data[offset + 3] = 255;
    }
  }
  flatContext.putImageData(flatImage, 0, 0);
  const flatPatchMap = makeTexture(flatCanvas, THREE.NoColorSpace);
  return { map, normalMap, flatPatchMap };
}

export function createRockTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const image = context.createImageData(canvas.width, canvas.height);
  const random = seededRandom(441);

  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const offset = (y * canvas.width + x) * 4;
      const grain = (random() - 0.5) * 70;
      const vein = Math.sin(x * 0.08 + y * 0.03) * 12;
      const mineral = rockNoise(x * 0.045, y * 0.045) * 24
        + rockNoise(x * 0.14 + 13, y * 0.14 - 7) * 8;
      const value = grain + vein + mineral;
      image.data[offset] = clampByte(135 + value);
      image.data[offset + 1] = clampByte(115 + value);
      image.data[offset + 2] = clampByte(95 + value);
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);

  // Fine cracks and mineral flecks keep the rocks from reading as flat polygons.
  for (let index = 0; index < 70; index += 1) {
    let x = random() * 256;
    let y = random() * 256;
    context.beginPath();
    context.moveTo(x, y);
    for (let segment = 0; segment < 4; segment += 1) {
      x += (random() - 0.5) * 24;
      y += (random() - 0.5) * 24;
      context.lineTo(x, y);
    }
    context.strokeStyle = 'rgba(40, 28, 22, 0.28)';
    context.lineWidth = 0.5 + random() * 1.5;
    context.stroke();
  }
  for (let index = 0; index < 450; index += 1) {
    const light = random() > 0.5;
    context.fillStyle = light ? 'rgba(225, 195, 160, 0.18)' : 'rgba(30, 22, 18, 0.2)';
    context.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1 + random() * 2);
  }

  const map = makeTexture(canvas);
  map.repeat.set(2, 2);
  const bumpMap = makeBumpMap(map);
  return { map, bumpMap };
}
