import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, seededRandom } from './terrain.js';

export const SANDWORM_ANIMATION_RATE = 0.5;
const BASE_WARNING_DURATION = 3.2;
const BASE_ATTACK_DURATION = 6.5;
// These are real-time durations. The visual timeline advances at half speed,
// while the attack scheduler retains its independent 18–26 second cooldown.
export const WARNING_DURATION = BASE_WARNING_DURATION / SANDWORM_ANIMATION_RATE;
// The supplied eruption is a 12-second source clip. The worm's visible popup
// ends at strikeAge 2.4 in animation time (11.2 real seconds from warning).
// Stretch the attack/audio timeline so the clip ends three seconds after that
// disappearance, while retaining the established popup animation.
export const SANDWORM_ERUPTION_DURATION = 12;
export const SANDWORM_ERUPTION_TAIL_DURATION = 3;
export const SANDWORM_DISAPPEARANCE_DURATION = WARNING_DURATION + 2.4 / SANDWORM_ANIMATION_RATE;
export const ERUPTION_PLAYBACK_DURATION = SANDWORM_DISAPPEARANCE_DURATION
  + SANDWORM_ERUPTION_TAIL_DURATION;
export const ERUPTION_PLAYBACK_RATE = SANDWORM_ERUPTION_DURATION / ERUPTION_PLAYBACK_DURATION;
export const ATTACK_DURATION = Math.max(
  BASE_ATTACK_DURATION / SANDWORM_ANIMATION_RATE,
  ERUPTION_PLAYBACK_DURATION,
);
// The pre-dust popup used an 8.2-unit radius. This is 1.5 times the previous
// restored popup: three times the pre-dust strike area and visible model.
const POPUP_SCALE = 3;
export const ATTACK_RADIUS = 8.2 * POPUP_SCALE;
export const ATTACK_INTERVAL_MIN = 18;
export const ATTACK_INTERVAL_MAX = 26;
export const SANDWORM_WIDTH = ATTACK_RADIUS * 2;
export const FULL_POP_UP_HEIGHT = 32 * POPUP_SCALE;
export const POP_UP_HEIGHT = FULL_POP_UP_HEIGHT * 0.31;
export const SANDWORM_MODEL_URL = '/assets/sandworm/scene.gltf';

const DUST_COUNT = 180;
const BODY_HEIGHT = 28 * POPUP_SCALE;
const TAU = Math.PI * 2;

function easeOut(value) {
  return 1 - (1 - value) ** 3;
}

// The source model lies along Z with its mouth at +Z. Turn that end upward,
// match the attack radius, and put the mouth at the top of the pop-up volume.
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

function cloneModel(template) {
  const model = cloneSkeleton(template);
  model.traverse((object) => {
    if (!object.isMesh) return;
    // Each attack owns its geometry and materials. Textures remain shared with
    // the loaded template so later attacks can reuse them safely.
    object.geometry = object.geometry.clone();
    if (Array.isArray(object.material)) {
      object.material = object.material.map((material) => material.clone());
    } else {
      object.material = object.material.clone();
    }
    object.castShadow = true;
    object.receiveShadow = true;
    object.frustumCulled = false;
  });
  return model;
}

export class SandwormVisual {
  constructor(scene, target, modelTemplate) {
    if (!modelTemplate) throw new Error('A loaded sandworm model is required');
    this.scene = scene;
    this.target = target.clone();
    this.target.y = heightAt(target.x, target.z);
    this.group = new THREE.Group();
    this.warning = new THREE.Group();
    this.group.visible = false;

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb36b,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ATTACK_RADIUS - 0.28 * POPUP_SCALE, ATTACK_RADIUS, 64),
      ringMaterial,
    );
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

    this.model = cloneModel(modelTemplate);
    this.group.add(this.model);
    this.mouthLight = new THREE.PointLight(0xff7b42, 0, 32 * POPUP_SCALE);
    this.mouthLight.position.y = BODY_HEIGHT + 0.8 * POPUP_SCALE;
    this.group.add(this.mouthLight);

    this.dustPositions = new Float32Array(DUST_COUNT * 3);
    this.dustVelocities = new Float32Array(DUST_COUNT * 3);
    const random = seededRandom(619);
    for (let index = 0; index < DUST_COUNT; index += 1) {
      const angle = random() * TAU;
      const speed = (3 + random() * 8) * POPUP_SCALE;
      this.dustVelocities[index * 3] = Math.cos(angle) * speed;
      this.dustVelocities[index * 3 + 1] = (3 + random() * 7) * POPUP_SCALE;
      this.dustVelocities[index * 3 + 2] = Math.sin(angle) * speed;
    }
    this.dustGeometry = new THREE.BufferGeometry();
    this.dustGeometry.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dust = new THREE.Points(this.dustGeometry, new THREE.PointsMaterial({
      color: 0xe0a06a,
      size: 0.7 * POPUP_SCALE,
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
    }));
    this.dust.position.copy(this.target);
    this.dust.visible = false;

    this.group.position.set(this.target.x, this.target.y - FULL_POP_UP_HEIGHT, this.target.z);
    scene.add(this.warning, this.group, this.dust);
  }

  updateDust(strikeAge) {
    const positions = this.dustGeometry.attributes.position;
    const time = Math.min(Math.max(0, strikeAge - 0.2), 2.8);
    for (let index = 0; index < DUST_COUNT; index += 1) {
      const offset = index * 3;
      const velocityX = this.dustVelocities[offset];
      const velocityY = this.dustVelocities[offset + 1];
      const velocityZ = this.dustVelocities[offset + 2];
      positions.setXYZ(
        index,
        velocityX * time,
        Math.max(0, velocityY * time - 3.2 * POPUP_SCALE * time * time),
        velocityZ * time,
      );
    }
    positions.needsUpdate = true;
    this.dust.visible = strikeAge >= 0.2 && strikeAge < 2.8;
    this.dust.material.opacity = Math.max(0, 0.78 - Math.max(0, strikeAge - 0.2) * 0.27);
  }

  update(age) {
    // `age` is real time from the game loop; all visual timing uses the slower
    // animation clock so the warning, eruption, dust, and cleanup stay aligned.
    const animationAge = age * SANDWORM_ANIMATION_RATE;
    const warningProgress = Math.min(animationAge / BASE_WARNING_DURATION, 1);
    const isWarning = animationAge < BASE_WARNING_DURATION;
    this.warning.visible = isWarning;
    this.ring.scale.setScalar(1 + Math.sin(animationAge * 9) * 0.035);
    this.innerRing.scale.setScalar(1 + Math.sin(animationAge * 12) * 0.18);
    this.ring.material.opacity = 0.55 + warningProgress * 0.4;
    this.innerRing.material.opacity = 0.35 + warningProgress * 0.55;
    this.disk.material.opacity = 0.06 + warningProgress * 0.12;

    if (isWarning) {
      this.group.visible = false;
      this.dust.visible = false;
      return;
    }

    const strikeAge = animationAge - BASE_WARNING_DURATION;
    this.updateDust(strikeAge);

    let rise;
    if (strikeAge < 0.2) rise = 0;
    else if (strikeAge < 0.8) rise = easeOut((strikeAge - 0.2) / 0.6);
    else if (strikeAge < 1.5) rise = 1;
    else rise = Math.max(0, 1 - (strikeAge - 1.5) / 0.9);
    // Use the real-time boundary directly so floating-point animation time
    // cannot leave the popup visible for one extra frame at disappearance.
    this.group.visible = strikeAge >= 0.2 && age < SANDWORM_DISAPPEARANCE_DURATION;
    this.group.position.y = this.target.y - FULL_POP_UP_HEIGHT + rise * POP_UP_HEIGHT;
    this.group.rotation.y = Math.sin(strikeAge * 1.4) * 0.08;
    this.group.rotation.z = Math.sin(strikeAge * 5) * 0.025 * rise;
    this.group.rotation.x = Math.cos(strikeAge * 3) * 0.02 * rise;
    this.mouthLight.intensity = rise * Math.max(0, 1 - strikeAge / 2.5) * 2;
    this.warning.visible = strikeAge < 0.35;
    this.ring.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
    this.innerRing.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
  }

  dispose() {
    this.scene.remove(this.warning, this.group, this.dust);
    const geometries = new Set();
    const materials = new Set();
    for (const root of [this.warning, this.group, this.dust]) {
      root.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
        else if (object.material) materials.add(object.material);
      });
    }
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }
}
