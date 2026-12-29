import * as THREE from 'three';
import { seededRandom } from './terrain.js';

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
      const ripple = Math.sin(y * 0.32 + Math.sin(x * 0.045) * 2) * 0.5 + 0.5;
      const grain = (random() - 0.5) * 22;
      const value = ripple * 18 + grain;
      image.data[offset] = clampByte(225 + value);
      image.data[offset + 1] = clampByte(211 + value);
      image.data[offset + 2] = clampByte(185 + value);
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);

  const map = makeTexture(canvas);
  map.repeat.set(28, 28);
  const bumpMap = makeBumpMap(map);
  return { map, bumpMap };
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
      image.data[offset] = clampByte(135 + grain + vein);
      image.data[offset + 1] = clampByte(115 + grain + vein);
      image.data[offset + 2] = clampByte(95 + grain + vein);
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

export function createSkyboxTexture() {
  const faces = [];
  const random = seededRandom(713);
  for (let face = 0; face < 6; face += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#353e59');
    gradient.addColorStop(0.48, '#b87562');
    gradient.addColorStop(0.72, '#e6a06c');
    gradient.addColorStop(1, '#9b5e45');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);

    for (let cloud = 0; cloud < 9; cloud += 1) {
      context.fillStyle = `rgba(255, 220, 180, ${0.025 + random() * 0.045})`;
      context.beginPath();
      context.ellipse(
        random() * 256,
        45 + random() * 85,
        30 + random() * 60,
        4 + random() * 8,
        0,
        0,
        Math.PI * 2,
      );
      context.fill();
    }

    // A low silhouette gives every cube face a distant horizon.
    context.beginPath();
    context.moveTo(0, 256);
    context.lineTo(0, 190);
    for (let x = 0; x <= 256; x += 16) {
      const y = 188 + Math.sin(x * 0.05 + face) * 12 + random() * 12;
      context.lineTo(x, y);
    }
    context.lineTo(256, 256);
    context.closePath();
    context.fillStyle = '#684a42';
    context.fill();
    faces.push(canvas);
  }

  const texture = new THREE.CubeTexture(faces);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
