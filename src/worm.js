import * as THREE from 'three';
import { heightAt } from './terrain.js';

export const WARNING_DURATION = 3.2;
export const ATTACK_DURATION = 5.8;
export const ATTACK_RADIUS = 5.4;

const BODY_RISE = 22;
const DUST_COUNT = 120;

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.88, flatShading: true, ...options });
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
    const ring = new THREE.Mesh(new THREE.RingGeometry(ATTACK_RADIUS - 0.22, ATTACK_RADIUS, 64), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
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

    for (let index = 0; index < 9; index += 1) {
      const radius = 2.35 - index * 0.12;
      const segmentHeight = 2.15;
      const segmentY = 1.1 + index * 2.1;
      const segment = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.88, radius, segmentHeight, 12),
        index % 2 ? ridgeMaterial : bodyMaterial,
      );
      segment.position.y = segmentY;
      this.group.add(segment);

      const ridge = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.91, 0.13, 6, 18), ridgeMaterial);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.y = segmentY + segmentHeight * 0.48;
      this.group.add(ridge);

      if (index % 2 === 0) {
        for (const side of [-1, 1]) {
          const spine = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.95, 5), ridgeMaterial);
          spine.position.set(side * radius * 0.92, segmentY, 0);
          spine.rotation.z = side * -Math.PI / 2;
          this.group.add(spine);
        }
      }
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 12), bodyMaterial);
    head.scale.set(1.15, 0.75, 1.15);
    head.position.y = 19.1;
    this.group.add(head);

    const jaw = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.38, 8, 24), ridgeMaterial);
    jaw.rotation.x = Math.PI / 2;
    jaw.position.y = 19.75;
    this.group.add(jaw);

    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.15, 24), mouthMaterial);
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.y = 19.82;
    this.group.add(mouth);

    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.9, 5), ridgeMaterial);
      tooth.position.set(Math.cos(angle) * 1.35, 19.95, Math.sin(angle) * 1.35);
      tooth.rotation.z = Math.cos(angle) * 0.45;
      tooth.rotation.x = Math.sin(angle) * 0.45;
      this.group.add(tooth);
    }

    this.mouthLight = new THREE.PointLight(0xff7b42, 0, 20);
    this.mouthLight.position.y = 20;
    this.group.add(this.mouthLight);
    this.group.traverse((object) => {
      if (object.isMesh) object.castShadow = true;
    });

    this.dustPositions = new Float32Array(DUST_COUNT * 3);
    this.dustVelocities = new Float32Array(DUST_COUNT * 3);
    for (let index = 0; index < DUST_COUNT; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 5;
      this.dustVelocities[index * 3] = Math.cos(angle) * speed;
      this.dustVelocities[index * 3 + 1] = 2 + Math.random() * 5;
      this.dustVelocities[index * 3 + 2] = Math.sin(angle) * speed;
    }
    this.dustGeometry = new THREE.BufferGeometry();
    this.dustGeometry.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dust = new THREE.Points(this.dustGeometry, new THREE.PointsMaterial({
      color: 0xe0a06a,
      size: 0.5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }));
    this.dust.position.copy(this.target);
    this.dust.visible = false;

    this.group.position.set(this.target.x, this.target.y - BODY_RISE, this.target.z);
    scene.add(this.warning, this.group, this.dust);
  }

  updateDust(strikeAge) {
    const positions = this.dustGeometry.attributes.position;
    const time = Math.min(strikeAge, 2.8);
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
    this.dust.visible = strikeAge < 2.8;
    this.dust.material.opacity = Math.max(0, 0.72 - strikeAge * 0.25);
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

    this.group.visible = true;
    const strikeAge = age - WARNING_DURATION;
    let rise;
    if (strikeAge < 0.5) rise = 1 - (1 - strikeAge / 0.5) ** 3;
    else if (strikeAge < 1.5) rise = 1;
    else rise = Math.max(0, 1 - (strikeAge - 1.5) / 0.8);
    this.group.position.y = this.target.y - BODY_RISE + rise * BODY_RISE;
    this.group.rotation.y = strikeAge * 0.08;
    this.group.rotation.z = Math.sin(strikeAge * 8) * 0.035 * rise;
    this.mouthLight.intensity = rise * Math.max(0, 1 - strikeAge / 2.5) * 2;
    this.warning.visible = strikeAge < 0.35;
    this.ring.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
    this.innerRing.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
    this.updateDust(strikeAge);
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
