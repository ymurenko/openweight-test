import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { heightAt, seededRandom } from './terrain.js';

export const WARNING_DURATION = 3.2;
export const DUST_DURATION = 3.6;
export const ATTACK_DURATION = WARNING_DURATION + DUST_DURATION + 0.4;
export const ATTACK_RADIUS = 8.2;
export const ATTACK_INTERVAL_MIN = 18;
export const ATTACK_INTERVAL_MAX = 26;
// The harvester is 42 units long. The dust cloud's footprint is wider than
// that so it can plausibly swallow the landmark; the ring remains the damage zone.
export const SANDWORM_WIDTH = 56;
export const FULL_POP_UP_HEIGHT = 32;
export const POP_UP_HEIGHT = FULL_POP_UP_HEIGHT * 0.31;
export const SANDWORM_MODEL_URL = '/assets/sandworm/scene.gltf';

const DUST_COUNT = 240;
const BODY_HEIGHT = 28;
const TAU = Math.PI * 2;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

// Normalize the reviewed asset for dimension checks and optional inspection.
// Runtime attacks use the dust-only visual below, so the large glTF is not
// loaded or rendered for every strike.
export function normalizeSandwormModel(source) {
  const model = new THREE.Group();
  model.name = 'sandworm-gltf';
  model.add(source);
  model.rotation.x = -Math.PI / 2;
  model.updateMatrixWorld(true);

  const initialBounds = new THREE.Box3().setFromObject(model);
  const initialSize = initialBounds.getSize(new THREE.Vector3());
  const crossSection = Math.max(initialSize.x, initialSize.z);
  if (!Number.isFinite(crossSection) || crossSection <= 0) {
    throw new Error('Sandworm model has no measurable cross-section');
  }

  model.scale.setScalar(SANDWORM_WIDTH / crossSection);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  model.position.x = -center.x;
  model.position.z = -center.z;
  model.position.y = BODY_HEIGHT - bounds.max.y;
  model.updateMatrixWorld(true);
  return model;
}

export async function loadSandwormModel(url = SANDWORM_MODEL_URL) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return normalizeSandwormModel(gltf.scene);
}

// A tiny generated radial texture gives the points a soft edge without a
// network asset, canvas dependency, or a second render pass.
function createDustTexture() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5) / size * 2 - 1;
      const dy = (y + 0.5) / size * 2 - 1;
      const distance = Math.min(1, Math.hypot(dx, dy));
      const alpha = Math.max(0, 1 - distance) ** 1.7;
      const offset = (y * size + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class SandwormVisual {
  constructor(scene, target) {
    this.scene = scene;
    this.target = target.clone();
    this.target.y = heightAt(target.x, target.z);
    this.warning = new THREE.Group();
    this.dustGroup = new THREE.Group();
    this.dustGroup.visible = false;

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb36b,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(ATTACK_RADIUS - 0.28, ATTACK_RADIUS, 64), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    ring.renderOrder = 4;
    this.ring = ring;
    this.warning.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.05, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffd19a,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.14;
    innerRing.renderOrder = 4;
    this.innerRing = innerRing;
    this.warning.add(innerRing);

    const disk = new THREE.Mesh(
      new THREE.CircleGeometry(ATTACK_RADIUS, 64),
      new THREE.MeshBasicMaterial({
        color: 0xb84e2e,
        transparent: true,
        opacity: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    disk.rotation.x = -Math.PI / 2;
    disk.position.y = 0.1;
    disk.renderOrder = 3;
    this.disk = disk;
    this.warning.add(disk);
    this.warning.position.copy(this.target);

    this.dustPositions = new Float32Array(DUST_COUNT * 3);
    this.dustColors = new Float32Array(DUST_COUNT * 3);
    this.dustAngles = new Float32Array(DUST_COUNT);
    this.dustSpeeds = new Float32Array(DUST_COUNT);
    this.dustLift = new Float32Array(DUST_COUNT);
    this.dustPhase = new Float32Array(DUST_COUNT);
    const random = seededRandom(619);
    const color = new THREE.Color();
    for (let index = 0; index < DUST_COUNT; index += 1) {
      this.dustAngles[index] = random() * TAU;
      this.dustSpeeds[index] = 5 + random() * 14;
      this.dustLift[index] = 2 + random() * 7;
      this.dustPhase[index] = random() * TAU;
      color.setHSL(0.075 + random() * 0.025, 0.42, 0.58 + random() * 0.16);
      this.dustColors[index * 3] = color.r;
      this.dustColors[index * 3 + 1] = color.g;
      this.dustColors[index * 3 + 2] = color.b;
    }
    this.dustGeometry = new THREE.BufferGeometry();
    this.dustGeometry.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dustGeometry.setAttribute('color', new THREE.BufferAttribute(this.dustColors, 3));
    this.dustTexture = createDustTexture();
    this.dust = new THREE.Points(this.dustGeometry, new THREE.PointsMaterial({
      color: 0xffffff,
      map: this.dustTexture,
      size: 3.8,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
    }));
    this.dust.frustumCulled = false;
    this.dustGroup.add(this.dust);

    // A soft billboard gives the particles a readable volume without a hard
    // circular mesh or another render pass. Both layers fade together.
    this.dustCloud = new THREE.Sprite(new THREE.SpriteMaterial({
      color: 0xc98c58,
      map: this.dustTexture,
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
    }));
    this.dustCloud.position.y = 3;
    this.dustCloud.renderOrder = 2;
    this.dustGroup.add(this.dustCloud);
    this.dustGroup.position.copy(this.target);
    scene.add(this.warning, this.dustGroup);
  }

  updateDust(strikeAge) {
    const time = Math.max(0, strikeAge);
    const progress = clamp01(time / DUST_DURATION);
    const expansion = 1 - Math.exp(-time * 1.35);
    const positions = this.dustGeometry.attributes.position;
    for (let index = 0; index < DUST_COUNT; index += 1) {
      const angle = this.dustAngles[index] + time * (0.18 + this.dustPhase[index] * 0.025);
      const radius = this.dustSpeeds[index] * expansion;
      positions.setXYZ(
        index,
        Math.cos(angle) * radius + Math.sin(time * 1.7 + this.dustPhase[index]) * time * 0.35,
        Math.max(0, this.dustLift[index] * time - 1.65 * time * time)
          + Math.sin(time * 2 + this.dustPhase[index]) * time * 0.18,
        Math.sin(angle) * radius + Math.cos(time * 1.4 + this.dustPhase[index]) * time * 0.3,
      );
    }
    positions.needsUpdate = true;
    const fadeIn = clamp01(time / 0.18);
    const fadeOut = 1 - clamp01((progress - 0.35) / 0.65);
    this.dust.visible = time < DUST_DURATION;
    this.dust.material.opacity = fadeIn * fadeOut * 0.78;
    this.dust.material.size = 4 + time * 1.6;
    this.dustCloud.visible = time < DUST_DURATION;
    this.dustCloud.scale.set(
      SANDWORM_WIDTH * (0.32 + expansion * 0.68),
      10 + expansion * 22,
      1,
    );
    this.dustCloud.material.rotation = time * 0.08;
    this.dustCloud.material.opacity = fadeIn * fadeOut * 0.3;
    this.dustGroup.visible = time < DUST_DURATION;
  }

  update(age) {
    const warningProgress = Math.min(age / WARNING_DURATION, 1);
    const isWarning = age < WARNING_DURATION;
    this.warning.visible = isWarning || age < WARNING_DURATION + 0.35;
    this.ring.scale.setScalar(1 + Math.sin(age * 9) * 0.035);
    this.innerRing.scale.setScalar(1 + Math.sin(age * 12) * 0.18);
    this.ring.material.opacity = isWarning
      ? 0.55 + warningProgress * 0.4
      : Math.max(0, 0.9 - (age - WARNING_DURATION) * 2.5);
    this.innerRing.material.opacity = isWarning
      ? 0.35 + warningProgress * 0.55
      : Math.max(0, 0.9 - (age - WARNING_DURATION) * 2.5);
    this.disk.material.opacity = isWarning ? 0.06 + warningProgress * 0.12 : 0;

    if (isWarning) {
      this.dustGroup.visible = false;
      return;
    }
    this.updateDust(age - WARNING_DURATION);
  }

  dispose() {
    this.scene.remove(this.warning, this.dustGroup);
    const geometries = new Set();
    const materials = new Set();
    for (const root of [this.warning, this.dustGroup]) {
      root.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
        else if (object.material) materials.add(object.material);
      });
    }
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.dustTexture.dispose();
  }
}
