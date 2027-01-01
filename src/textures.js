import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { seededRandom } from './terrain.js';

const sandNoise = createNoise2D(seededRandom(7331));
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

export function createSandTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const image = context.createImageData(canvas.width, canvas.height);
  const random = seededRandom(991);

  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const offset = (y * canvas.width + x) * 4;
      const grain = (random() - 0.5) * 12;
      const clouds = sandNoise(x * 0.025, y * 0.025) * 7
        + sandNoise(x * 0.09 + 31, y * 0.09 - 17) * 3;
      const value = grain + clouds;
      image.data[offset] = clampByte(232 + value);
      image.data[offset + 1] = clampByte(218 + value);
      image.data[offset + 2] = clampByte(194 + value);
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);

  // Ripples are shading detail, not geometry. Integer frequencies make the
  // diagonal pattern tile seamlessly; its crests are perpendicular to the
  // world wind (0.8, 0.6), whose UV projection is (0.8, -0.6).
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = canvas.width;
  normalCanvas.height = canvas.height;
  const normalContext = normalCanvas.getContext('2d');
  const normalImage = normalContext.createImageData(canvas.width, canvas.height);
  const heights = new Float32Array(canvas.width * canvas.height);
  const tau = Math.PI * 2;
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const u = x / canvas.width;
      const v = y / canvas.height;
      const phase = tau * (4 * u - 3 * v) * 6
        + Math.sin(tau * (3 * u + 4 * v)) * 0.65;
      heights[y * canvas.width + x] = Math.sin(phase);
    }
  }
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const offset = (y * canvas.width + x) * 4;
      const left = heights[y * canvas.width + ((x + canvas.width - 1) % canvas.width)];
      const right = heights[y * canvas.width + ((x + 1) % canvas.width)];
      const up = heights[((y + canvas.height - 1) % canvas.height) * canvas.width + x];
      const down = heights[((y + 1) % canvas.height) * canvas.width + x];
      // A small normal perturbation stands in for centimetre-high ripples.
      const nx = -(right - left) * 1.1;
      const ny = -(down - up) * 1.1;
      const length = Math.hypot(nx, ny, 1);
      normalImage.data[offset] = clampByte((nx / length * 0.5 + 0.5) * 255);
      normalImage.data[offset + 1] = clampByte((ny / length * 0.5 + 0.5) * 255);
      normalImage.data[offset + 2] = clampByte((1 / length * 0.5 + 0.5) * 255);
      normalImage.data[offset + 3] = 255;
    }
  }
  normalContext.putImageData(normalImage, 0, 0);

  const map = makeTexture(canvas);
  map.repeat.set(190, 190);
  const normalMap = makeTexture(normalCanvas, THREE.NoColorSpace);
  normalMap.repeat.set(190, 190);
  return { map, normalMap };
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
