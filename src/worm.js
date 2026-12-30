import * as THREE from 'three';
import { heightAt, seededRandom } from './terrain.js';

export const WARNING_DURATION = 3.2;
export const ATTACK_DURATION = 6.5;
export const ATTACK_RADIUS = 8.2;
export const FULL_POP_UP_HEIGHT = 32;
export const POP_UP_HEIGHT = FULL_POP_UP_HEIGHT * 0.31;

const DUST_COUNT = 180;
const BODY_HEIGHT = 28;
const BODY_RINGS = 48;
const BODY_SIDES = 32;
const TAU = Math.PI * 2;
const CONE_AXIS = new THREE.Vector3(0, 1, 0);
const JAW_OPEN_ANGLE = 1.12;
const TOOTH_LAYERS = [
  { count: 28, radius: 3.25, length: 2.1, width: 0.28, height: 0.18, offset: 0 },
  { count: 24, radius: 2.65, length: 1.65, width: 0.23, height: 0.28, offset: 0.08 },
  { count: 18, radius: 2.05, length: 1.2, width: 0.18, height: 0.38, offset: 0.16 },
];

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...options });
}

function easeOut(value) {
  return 1 - (1 - value) ** 3;
}

function bodyRadius(t) {
  const taper = 0.96 - t * 0.18;
  const folds = 1 + Math.sin(t * Math.PI * 18) * 0.022;
  return ATTACK_RADIUS * taper * folds;
}

function bodyCenter(t, time, activity) {
  return {
    x: Math.sin(t * 5.2 + time * 2.1) * 0.65 * t * activity,
    z: Math.cos(t * 4.1 + time * 1.6) * 0.45 * t * activity,
  };
}

function createWormBumpTexture() {
  const size = 128;
  const random = seededRandom(812);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const fold = Math.sin(y * 0.42 + Math.sin(x * 0.08) * 2) * 0.5 + 0.5;
      const value = Math.max(0, Math.min(255, 80 + fold * 100 + random() * 70));
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 6);
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createBodyGeometry() {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ring = 0; ring <= BODY_RINGS; ring += 1) {
    const t = ring / BODY_RINGS;
    const center = bodyCenter(t, 0, 1);
    const radius = bodyRadius(t);
    for (let side = 0; side < BODY_SIDES; side += 1) {
      const angle = (side / BODY_SIDES) * TAU;
      const fold = 1 + Math.sin(t * 42 + angle * 3) * 0.022;
      positions.push(
        center.x + Math.cos(angle) * radius * fold,
        t * BODY_HEIGHT,
        center.z + Math.sin(angle) * radius * fold,
      );
      uvs.push(side / BODY_SIDES, t * 6);
    }
  }

  for (let ring = 0; ring < BODY_RINGS; ring += 1) {
    for (let side = 0; side < BODY_SIDES; side += 1) {
      const next = (side + 1) % BODY_SIDES;
      const lower = ring * BODY_SIDES + side;
      const lowerNext = ring * BODY_SIDES + next;
      const upper = (ring + 1) * BODY_SIDES + side;
      const upperNext = (ring + 1) * BODY_SIDES + next;
      indices.push(lower, upper, lowerNext, lowerNext, upper, upperNext);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class SandwormVisual {
  constructor(scene, target) {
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

    this.bodyBumpTexture = createWormBumpTexture();
    const bodyMaterial = makeMaterial(0x4a2a24, {
      roughness: 0.9,
      bumpMap: this.bodyBumpTexture,
      bumpScale: 0.16,
    });
    const ridgeMaterial = makeMaterial(0x8a5a3c, { roughness: 0.86 });
    const mouthMaterial = makeMaterial(0x160d0d, {
      emissive: 0x4a1008,
      emissiveIntensity: 0.7,
      side: THREE.DoubleSide,
    });
    const jawMaterial = makeMaterial(0x5a3028, {
      roughness: 0.88,
      emissive: 0x1a0705,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
    });

    this.body = new THREE.Mesh(createBodyGeometry(), bodyMaterial);
    this.body.name = 'worm-body';
    this.group.add(this.body);

    this.bodySpines = [];
    const spineGeometry = new THREE.ConeGeometry(0.24, 0.8, 7);
    const spineLevels = [0.16, 0.28, 0.4, 0.52, 0.64, 0.76];
    for (const t of spineLevels) {
      for (const side of [-1, 1]) {
        const spine = new THREE.Mesh(spineGeometry, ridgeMaterial);
        spine.name = `body-spine-${t}-${side}`;
        spine.userData.t = t;
        spine.userData.side = side;
        this.bodySpines.push(spine);
        this.group.add(spine);
      }
    }

    this.head = new THREE.Group();
    this.head.name = 'worm-head';
    this.group.add(this.head);

    const headCollar = new THREE.Mesh(
      new THREE.CircleGeometry(bodyRadius(1) * 1.08, BODY_SIDES),
      bodyMaterial,
    );
    headCollar.name = 'head-collar';
    headCollar.rotation.x = -Math.PI / 2;
    this.head.add(headCollar);

    const mouthRim = new THREE.Mesh(new THREE.TorusGeometry(3.9, 0.38, 12, 48), ridgeMaterial);
    mouthRim.name = 'mouth-rim';
    mouthRim.rotation.x = Math.PI / 2;
    mouthRim.position.y = 0.28;
    this.head.add(mouthRim);

    const mouth = new THREE.Mesh(new THREE.CircleGeometry(3.55, 48), mouthMaterial);
    mouth.name = 'mouth';
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.y = 0.12;
    this.head.add(mouth);

    // Each jaw is hinged along the mouth's diameter. Teeth ride with the plates.
    this.jawAssembly = new THREE.Group();
    this.jawAssembly.name = 'jaw-assembly';
    this.jawAssembly.position.y = 0.22;
    this.jawAssembly.rotation.x = -Math.PI / 2;
    this.head.add(this.jawAssembly);

    this.jawLeft = new THREE.Group();
    this.jawLeft.name = 'jaw-left';
    this.jawRight = new THREE.Group();
    this.jawRight.name = 'jaw-right';
    this.jawAssembly.add(this.jawLeft, this.jawRight);

    const leftPlate = new THREE.Mesh(
      new THREE.CircleGeometry(3.55, 32, Math.PI / 2, Math.PI),
      jawMaterial,
    );
    leftPlate.name = 'jaw-left-plate';
    this.jawLeft.add(leftPlate);
    const rightPlate = new THREE.Mesh(
      new THREE.CircleGeometry(3.55, 32, -Math.PI / 2, Math.PI),
      jawMaterial,
    );
    rightPlate.name = 'jaw-right-plate';
    this.jawRight.add(rightPlate);

    const toothMaterial = makeMaterial(0xc49a78, { roughness: 0.72, flatShading: true });
    const toothDirection = new THREE.Vector3();
    for (const [layerIndex, layer] of TOOTH_LAYERS.entries()) {
      const toothGeometry = new THREE.ConeGeometry(layer.width, layer.length, 7);
      for (let index = 0; index < layer.count; index += 1) {
        const angle = (index / layer.count) * TAU + layer.offset;
        const x = Math.cos(angle) * layer.radius;
        const y = -Math.sin(angle) * layer.radius;
        const jaw = x < 0 ? this.jawLeft : this.jawRight;
        const tooth = new THREE.Mesh(toothGeometry, toothMaterial);
        tooth.name = `mouth-tooth-${layerIndex}-${index}`;
        tooth.userData.layer = layerIndex;
        tooth.position.set(x, y, layer.height);
        toothDirection.set(-Math.cos(angle), Math.sin(angle), 0.16).normalize();
        tooth.quaternion.setFromUnitVectors(CONE_AXIS, toothDirection);
        jaw.add(tooth);
      }
    }
    this.updateMouthClosure(0);

    this.mouthLight = new THREE.PointLight(0xff7b42, 0, 32);
    this.mouthLight.position.y = 0.8;
    this.head.add(this.mouthLight);

    this.spineDirection = new THREE.Vector3();
    this.updateBodyPose(0, 1);
    this.group.traverse((object) => {
      if (object.isMesh) object.castShadow = true;
    });

    this.dustPositions = new Float32Array(DUST_COUNT * 3);
    this.dustVelocities = new Float32Array(DUST_COUNT * 3);
    const random = seededRandom(619);
    for (let index = 0; index < DUST_COUNT; index += 1) {
      const angle = random() * TAU;
      const speed = 3 + random() * 8;
      this.dustVelocities[index * 3] = Math.cos(angle) * speed;
      this.dustVelocities[index * 3 + 1] = 3 + random() * 7;
      this.dustVelocities[index * 3 + 2] = Math.sin(angle) * speed;
    }
    this.dustGeometry = new THREE.BufferGeometry();
    this.dustGeometry.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dust = new THREE.Points(this.dustGeometry, new THREE.PointsMaterial({
      color: 0xe0a06a,
      size: 0.7,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }));
    this.dust.position.copy(this.target);
    this.dust.visible = false;

    this.group.position.set(this.target.x, this.target.y - FULL_POP_UP_HEIGHT, this.target.z);
    scene.add(this.warning, this.group, this.dust);
  }

  updateBodyPose(time, activity) {
    const positions = this.body.geometry.attributes.position;
    for (let ring = 0; ring <= BODY_RINGS; ring += 1) {
      const t = ring / BODY_RINGS;
      const center = bodyCenter(t, time, activity);
      const radius = bodyRadius(t);
      for (let side = 0; side < BODY_SIDES; side += 1) {
        const angle = (side / BODY_SIDES) * TAU;
        const fold = 1 + Math.sin(t * 42 + angle * 3 + time * 1.8) * 0.022 * activity;
        const pulse = 1 + Math.sin(time * 3 + t * 20) * 0.012 * activity;
        positions.setXYZ(
          ring * BODY_SIDES + side,
          center.x + Math.cos(angle) * radius * fold * pulse,
          t * BODY_HEIGHT,
          center.z + Math.sin(angle) * radius * fold * pulse,
        );
      }
    }
    positions.needsUpdate = true;
    this.body.geometry.computeVertexNormals();

    const top = bodyCenter(1, time, activity);
    this.head.position.set(top.x, BODY_HEIGHT + 0.12, top.z);
    this.head.rotation.x = Math.sin(time * 2.8) * 0.08 * activity;
    this.head.rotation.z = Math.cos(time * 2.2) * 0.1 * activity;

    for (const spine of this.bodySpines) {
      const t = spine.userData.t;
      const side = spine.userData.side;
      const center = bodyCenter(t, time, activity);
      const radius = bodyRadius(t);
      const angle = side > 0 ? 0 : Math.PI;
      spine.position.set(
        center.x + Math.cos(angle) * radius * 0.96,
        t * BODY_HEIGHT,
        center.z + Math.sin(angle) * radius * 0.96,
      );
      this.spineDirection.set(Math.cos(angle), 0.35, Math.sin(angle)).normalize();
      spine.quaternion.setFromUnitVectors(CONE_AXIS, this.spineDirection);
    }
  }

  updateMouthClosure(closure) {
    const openAngle = JAW_OPEN_ANGLE * (1 - THREE.MathUtils.clamp(closure, 0, 1));
    this.jawLeft.rotation.y = openAngle;
    this.jawRight.rotation.y = -openAngle;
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
        Math.max(0, velocityY * time - 3.2 * time * time),
        velocityZ * time,
      );
    }
    positions.needsUpdate = true;
    this.dust.visible = strikeAge >= 0.2 && strikeAge < 2.8;
    this.dust.material.opacity = Math.max(0, 0.78 - Math.max(0, strikeAge - 0.2) * 0.27);
  }

  update(age) {
    const warningProgress = Math.min(age / WARNING_DURATION, 1);
    const isWarning = age < WARNING_DURATION;
    this.warning.visible = isWarning;
    this.ring.scale.setScalar(1 + Math.sin(age * 9) * 0.035);
    this.innerRing.scale.setScalar(1 + Math.sin(age * 12) * 0.18);
    this.ring.material.opacity = 0.55 + warningProgress * 0.4;
    this.innerRing.material.opacity = 0.35 + warningProgress * 0.55;
    this.disk.material.opacity = 0.06 + warningProgress * 0.12;

    if (isWarning) {
      this.group.visible = false;
      this.dust.visible = false;
      this.updateMouthClosure(0);
      return;
    }

    const strikeAge = age - WARNING_DURATION;
    this.updateDust(strikeAge);
    this.updateMouthClosure(THREE.MathUtils.smoothstep(strikeAge, 1.2, 1.75));

    let rise;
    if (strikeAge < 0.2) rise = 0;
    else if (strikeAge < 0.8) rise = easeOut((strikeAge - 0.2) / 0.6);
    else if (strikeAge < 1.5) rise = 1;
    else rise = Math.max(0, 1 - (strikeAge - 1.5) / 0.9);
    this.updateBodyPose(strikeAge, rise);
    this.group.visible = strikeAge >= 0.2 && strikeAge < 2.4;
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
    this.bodyBumpTexture.dispose();
  }
}
