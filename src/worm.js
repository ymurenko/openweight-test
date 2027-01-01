import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt } from './terrain.js';

export const SANDWORM_ANIMATION_RATE = 0.5;
const BASE_WARNING_DURATION = 3.2;
const BASE_ATTACK_DURATION = 6.5;
// These are real-time durations. The visual timeline advances at half speed,
// while the attack scheduler retains its independent 18–26 second cooldown.
export const WARNING_DURATION = BASE_WARNING_DURATION / SANDWORM_ANIMATION_RATE;
// The supplied eruption is a 12-second source clip. Keep its established
// 14.2-second playback and attack timeline while the visible return is slowed.
export const SANDWORM_ERUPTION_DURATION = 12;
export const SANDWORM_ERUPTION_TAIL_DURATION = 1.2;
const RETURN_START_AGE = 1.5;
const RETURN_DURATION = 1.8;
const RETURN_END_AGE = RETURN_START_AGE + RETURN_DURATION;
export const SANDWORM_DISAPPEARANCE_DURATION = WARNING_DURATION
  + RETURN_END_AGE / SANDWORM_ANIMATION_RATE;
export const SANDWORM_MOUTH_EMERGENCE_AGE = WARNING_DURATION + 0.2 / SANDWORM_ANIMATION_RATE;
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

const BODY_HEIGHT = 28 * POPUP_SCALE;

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
  constructor(scene, target, modelTemplate, dust = null) {
    if (!modelTemplate) throw new Error('A loaded sandworm model is required');
    this.scene = scene;
    this.dust = dust;
    this.dustEmitted = false;
    this.dustEmission = 0;
    this.lastDustAge = null;
    this.groundPoint = new THREE.Vector3();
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
    // Bounds are local to the group while it is still at the origin. They let
    // the dust emitter stop once the visible body has passed below the sand.
    this.modelBounds = new THREE.Box3().setFromObject(this.model);
    this.mouthLight = new THREE.PointLight(0xff7b42, 0, 32 * POPUP_SCALE);
    this.mouthLight.position.y = BODY_HEIGHT + 0.8 * POPUP_SCALE;
    this.group.add(this.mouthLight);

    this.group.position.set(this.target.x, this.target.y - FULL_POP_UP_HEIGHT, this.target.z);
    scene.add(this.warning, this.group);
  }

  update(age) {
    const dustDt = this.lastDustAge === null ? 0 : Math.max(0, age - this.lastDustAge);
    this.lastDustAge = age;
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
      return null;
    }

    const strikeAge = animationAge - BASE_WARNING_DURATION;
    const emerged = age >= SANDWORM_MOUTH_EMERGENCE_AGE;
    const emitEruption = emerged && !this.dustEmitted;
    if (emitEruption) {
      this.dustEmitted = true;
      // Start a dense wall at the warning ring, then fill the central clip area
      // with larger, opaque clouds so no bare ground shows through the worm.
      this.dust?.burst(this.target, {
        count: 192,
        innerRadius: ATTACK_RADIUS * 0.82,
        radius: ATTACK_RADIUS * 1.05,
        speed: 20,
        upward: 10,
        size: 22,
        growth: 24,
        lifetime: 5.5,
        opacity: 0.82,
      });
      this.dust?.burst(this.target, {
        count: 96,
        radius: ATTACK_RADIUS * 0.92,
        speed: 8,
        upward: 5,
        size: 26,
        growth: 26,
        lifetime: 5,
        opacity: 0.88,
      });
    }

    let rise;
    if (strikeAge < 0.2) rise = 0;
    else if (strikeAge < 0.8) rise = easeOut((strikeAge - 0.2) / 0.6);
    else if (strikeAge < 1.5) rise = 1;
    else {
      const returnProgress = Math.min(1, (strikeAge - RETURN_START_AGE) / RETURN_DURATION);
      // Ease-in-circ return progress starts gently and accelerates into the
      // sand. Using the remaining height keeps rise at 1 when progress is 0.
      rise = Math.sqrt(Math.max(0, 1 - returnProgress ** 2));
    }
    // Use the real-time boundary directly so floating-point animation time
    // cannot leave the popup visible for one extra frame at disappearance.
    this.group.visible = emerged && age < SANDWORM_DISAPPEARANCE_DURATION;
    this.group.position.y = this.target.y - FULL_POP_UP_HEIGHT + rise * POP_UP_HEIGHT;
    this.group.rotation.y = Math.sin(strikeAge * 1.4) * 0.08;
    this.group.rotation.z = Math.sin(strikeAge * 5) * 0.025 * rise;
    this.group.rotation.x = Math.cos(strikeAge * 3) * 0.02 * rise;

    // Cover the complete footprint where the vertical body meets the sand.
    // The ring hides the outside clipping boundary and the interior clouds
    // hide boundaries across uneven terrain. Re-emit during both rise and
    // return, but stop once the body bounds are completely below ground.
    this.group.updateMatrixWorld(true);
    this.groundPoint.set(this.target.x, this.target.y, this.target.z);
    this.group.worldToLocal(this.groundPoint);
    const intersectsTerrain = this.groundPoint.y >= this.modelBounds.min.y
      && this.groundPoint.y <= this.modelBounds.max.y;
    if (this.group.visible && intersectsTerrain && dustDt > 0) {
      this.dustEmission += dustDt;
      const interval = 0.14;
      const emissions = Math.min(4, Math.floor(this.dustEmission / interval));
      if (emissions > 0) {
        this.dustEmission = Math.min(this.dustEmission - emissions * interval, interval);
        for (let index = 0; index < emissions; index += 1) {
          this.dust?.emit?.(this.target, {
            count: 12,
            innerRadius: ATTACK_RADIUS * 0.72,
            radius: ATTACK_RADIUS * 0.98,
            speed: 3,
            upward: 3,
            size: 22,
            growth: 14,
            lifetime: 3,
            opacity: 0.82,
          });
          this.dust?.emit?.(this.target, {
            count: 10,
            radius: ATTACK_RADIUS * 0.72,
            speed: 2,
            upward: 2,
            size: 26,
            growth: 16,
            lifetime: 2.8,
            opacity: 0.88,
          });
        }
      }
    } else {
      this.dustEmission = 0;
    }

    this.mouthLight.intensity = rise * Math.max(0, 1 - strikeAge / 2.5) * 2;
    this.warning.visible = strikeAge < 0.35;
    this.ring.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
    this.innerRing.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
    return emitEruption ? 'eruption' : null;
  }

  dispose() {
    this.scene.remove(this.warning, this.group);
    const geometries = new Set();
    const materials = new Set();
    for (const root of [this.warning, this.group]) {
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
