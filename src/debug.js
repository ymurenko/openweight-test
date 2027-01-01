import * as THREE from 'three';

export const FREE_FLIGHT_SPEED = 24;

// Move a standalone debug camera through the world. There is deliberately no
// terrain, play-area, gravity, or collider query in this path.
export function updateFreeFlight(position, keys, yaw, pitch, dt, speed = FREE_FLIGHT_SPEED) {
  const forwardAmount = Number(keys.has('KeyW') || keys.has('ArrowUp'))
    - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const rightAmount = Number(keys.has('KeyD') || keys.has('ArrowRight'))
    - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const upAmount = Number(keys.has('Space')) - Number(keys.has('ShiftLeft') || keys.has('ShiftRight'));
  const horizontal = Math.cos(pitch);
  const x = -Math.sin(yaw) * horizontal * forwardAmount + Math.cos(yaw) * rightAmount;
  const y = Math.sin(pitch) * forwardAmount + upAmount;
  const z = -Math.cos(yaw) * horizontal * forwardAmount - Math.sin(yaw) * rightAmount;
  const length = Math.hypot(x, y, z);
  if (length === 0 || dt <= 0) return position;
  const scale = speed * dt / length;
  position.x += x * scale;
  position.y += y * scale;
  position.z += z * scale;
  return position;
}

export function formatCoordinates(position, yaw = 0, pitch = 0) {
  const coordinate = (value) => Number(value).toFixed(2);
  return `X ${coordinate(position.x)}  Y ${coordinate(position.y)}  Z ${coordinate(position.z)}`;
}

export function formatViewAngles(yaw, pitch) {
  const degrees = (radians) => (radians * 180 / Math.PI).toFixed(1);
  return `YAW ${degrees(yaw)}°  PITCH ${degrees(pitch)}°`;
}

export function screenshotFilename(
  date = new Date(),
  position = { x: 0, y: 0, z: 0 },
  yaw = 0,
  pitch = 0,
) {
  const timestamp = date.toISOString().replace(/[:.]/g, '-');
  const coordinate = (value) => Number(value).toFixed(2);
  const angle = (radians) => (radians * 180 / Math.PI).toFixed(1);
  return `${timestamp}_X${coordinate(position.x)}_Y${coordinate(position.y)}_Z${coordinate(position.z)}_YAW${angle(yaw)}_PITCH${angle(pitch)}.png`;
}

// Capture immediately after the composer renders. The canvas contains only the
// WebGL scene, not Stats.js, the HUD, or the pause menu. The anchor uses the
// browser's normal download destination and filename handling.
export function downloadCanvasScreenshot(canvas, {
  documentRef = globalThis.document,
  urlApi = globalThis.URL,
  date = new Date(),
  position = { x: 0, y: 0, z: 0 },
  yaw = 0,
  pitch = 0,
  filename = screenshotFilename(date, position, yaw, pitch),
} = {}) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('The browser could not encode the screenshot.'));
        return;
      }
      const url = urlApi.createObjectURL(blob);
      const anchor = documentRef.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = 'none';
      documentRef.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      urlApi.revokeObjectURL(url);
      resolve(filename);
    }, 'image/png');
  });
}

const BOX_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// Return line-segment vertices for the actual collision triangles. Colliders
// without triangles use their rectangular broad-phase bounds as a fallback.
export function colliderLinePositions(collider) {
  const positions = [];
  if (collider.triangles?.length) {
    for (let offset = 0; offset + 8 < collider.triangles.length; offset += 9) {
      for (const [first, second] of [[0, 1], [1, 2], [2, 0]]) {
        for (const corner of [first, second]) {
          positions.push(
            collider.triangles[offset + corner * 3],
            collider.triangles[offset + corner * 3 + 1],
            collider.triangles[offset + corner * 3 + 2],
          );
        }
      }
    }
    return new Float32Array(positions);
  }

  const { minX, maxX, minY, maxY, minZ, maxZ } = collider;
  const corners = [
    [minX, minY, minZ], [maxX, minY, minZ], [maxX, minY, maxZ], [minX, minY, maxZ],
    [minX, maxY, minZ], [maxX, maxY, minZ], [maxX, maxY, maxZ], [minX, maxY, maxZ],
  ];
  for (const [first, second] of BOX_EDGES) positions.push(...corners[first], ...corners[second]);
  return new Float32Array(positions);
}

function clearLines(group) {
  for (const line of group.children) line.geometry.dispose();
  group.clear();
}

function addColliderLines(group, colliders, material) {
  for (const collider of colliders) {
    if (collider.disabled) continue;
    const positions = colliderLinePositions(collider);
    if (!positions.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const line = new THREE.LineSegments(geometry, material);
    line.frustumCulled = false;
    line.renderOrder = 10;
    group.add(line);
  }
}

export class CollisionDebugView {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'debug-collision-geometry';
    this.staticGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.group.add(this.staticGroup, this.dynamicGroup);
    this.material = new THREE.LineBasicMaterial({
      color: 0x66f6ff,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      depthWrite: false,
    });
    this.dynamicMaterial = new THREE.LineBasicMaterial({
      color: 0xff8bd8,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
    });
    this.group.visible = false;
    scene.add(this.group);
  }

  setStaticColliders(colliders) {
    clearLines(this.staticGroup);
    addColliderLines(this.staticGroup, colliders, this.material);
  }

  updateDynamicColliders(colliders) {
    clearLines(this.dynamicGroup);
    addColliderLines(this.dynamicGroup, colliders, this.dynamicMaterial);
  }

  setVisible(visible) {
    this.group.visible = visible;
  }

  dispose() {
    clearLines(this.staticGroup);
    clearLines(this.dynamicGroup);
    this.material.dispose();
    this.dynamicMaterial.dispose();
    this.group.removeFromParent();
  }
}
