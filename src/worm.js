import * as THREE from 'three';
import { heightAt } from './terrain.js';

export const WARNING_DURATION = 3.2;
export const ATTACK_DURATION = 6.5;
export const ATTACK_RADIUS = 8.2;
export const FULL_POP_UP_HEIGHT = 32;
export const POP_UP_HEIGHT = FULL_POP_UP_HEIGHT * 0.3;

const DUST_COUNT = 180;

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, flatShading: true, ...options });
}

function easeOut(value) {
  return 1 - (1 - value) ** 3;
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

    const bodyMaterial = makeMaterial(0x3b2422);
    const ridgeMaterial = makeMaterial(0x8a5a3c);
    const mouthMaterial = makeMaterial(0x160d0d, {
      emissive: 0x4a1008,
      emissiveIntensity: 0.7,
      side: THREE.DoubleSide,
    });

    // Keep every visible body section as wide as the warning ring.
    for (let index = 0; index < 10; index += 1) {
      const radius = ATTACK_RADIUS;
      const segmentHeight = 2.8;
      const segmentY = 1.4 + index * 2.7;
      const segment = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.86, radius, segmentHeight, 16),
        index % 2 ? ridgeMaterial : bodyMaterial,
      );
      segment.name = `body-segment-${index}`;
      segment.position.y = segmentY;
      this.group.add(segment);

      const ridge = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.88, 0.18, 8, 24), ridgeMaterial);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.y = segmentY + segmentHeight * 0.48;
      this.group.add(ridge);

      if (index % 2 === 0) {
        for (const side of [-1, 1]) {
          const spine = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.5, 6), ridgeMaterial);
          spine.position.set(side * radius * 0.9, segmentY, 0);
          spine.rotation.z = side * -Math.PI / 2;
          this.group.add(spine);
        }
      }
    }

    const mouthRim = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.42, 10, 40), ridgeMaterial);
    mouthRim.name = 'mouth-rim';
    mouthRim.rotation.x = Math.PI / 2;
    mouthRim.position.y = 27.25;
    this.group.add(mouthRim);

    const mouth = new THREE.Mesh(new THREE.CircleGeometry(4, 40), mouthMaterial);
    mouth.name = 'mouth';
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.y = 27.32;
    this.group.add(mouth);

    const toothMaterial = makeMaterial(0xc49a78);
    const toothDirection = new THREE.Vector3();
    const coneAxis = new THREE.Vector3(0, 1, 0);
    for (let index = 0; index < 28; index += 1) {
      const angle = (index / 28) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.34, 2.4, 6), toothMaterial);
      tooth.name = `mouth-tooth-${index}`;
      tooth.position.set(Math.cos(angle) * 3.55, 27.55, Math.sin(angle) * 3.55);
      toothDirection.set(-Math.cos(angle), 0.18, -Math.sin(angle)).normalize();
      tooth.quaternion.setFromUnitVectors(coneAxis, toothDirection);
      this.group.add(tooth);
    }

    this.mouthLight = new THREE.PointLight(0xff7b42, 0, 32);
    this.mouthLight.position.y = 27.8;
    this.group.add(this.mouthLight);
    this.group.traverse((object) => {
      if (object.isMesh) object.castShadow = true;
    });

    this.dustPositions = new Float32Array(DUST_COUNT * 3);
    this.dustVelocities = new Float32Array(DUST_COUNT * 3);
    for (let index = 0; index < DUST_COUNT; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 8;
      this.dustVelocities[index * 3] = Math.cos(angle) * speed;
      this.dustVelocities[index * 3 + 1] = 3 + Math.random() * 7;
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
      return;
    }

    const strikeAge = age - WARNING_DURATION;
    this.updateDust(strikeAge);

    let rise;
    if (strikeAge < 0.2) rise = 0;
    else if (strikeAge < 0.8) rise = easeOut((strikeAge - 0.2) / 0.6);
    else if (strikeAge < 1.5) rise = 1;
    else rise = Math.max(0, 1 - (strikeAge - 1.5) / 0.9);
    this.group.visible = strikeAge >= 0.2 && strikeAge < 2.4;
    this.group.position.y = this.target.y - FULL_POP_UP_HEIGHT + rise * POP_UP_HEIGHT;
    this.group.rotation.y = strikeAge * 0.06;
    this.group.rotation.z = Math.sin(strikeAge * 5) * 0.08 * rise;
    this.group.rotation.x = Math.sin(strikeAge * 3) * 0.06 * rise;
    this.mouthLight.intensity = rise * Math.max(0, 1 - strikeAge / 2.5) * 2;
    this.warning.visible = strikeAge < 0.35;
    this.ring.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
    this.innerRing.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
  }

  dispose() {
    this.scene.remove(this.warning, this.group, this.dust);
    for (const root of [this.warning, this.group, this.dust]) {
      root.traverse((object) => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material?.dispose();
      });
    }
  }
}
