import * as THREE from 'three';
import { heightAt } from './terrain.js';

export const WARNING_DURATION = 3.2;
export const ATTACK_DURATION = 6.5;
export const ATTACK_RADIUS = 8.2;

const BODY_RISE = 32;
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
    this.mouthAssembly = new THREE.Group();
    this.crater = new THREE.Group();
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

    // A broad, tapering body reads as a creature rather than a vertical pole.
    for (let index = 0; index < 10; index += 1) {
      const radius = 5.2 - index * 0.17;
      const segmentHeight = 2.8;
      const segmentY = 1.4 + index * 2.7;
      const segment = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.86, radius, segmentHeight, 16),
        index % 2 ? ridgeMaterial : bodyMaterial,
      );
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

    const head = new THREE.Mesh(new THREE.SphereGeometry(4.2, 20, 14), bodyMaterial);
    head.scale.set(1.1, 0.65, 1.1);
    head.position.y = 28;
    this.group.add(head);

    const jaw = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.75, 10, 32), ridgeMaterial);
    jaw.rotation.x = Math.PI / 2;
    jaw.position.y = 28.65;
    this.group.add(jaw);

    const mouth = new THREE.Mesh(new THREE.CircleGeometry(3.15, 32), mouthMaterial);
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.y = 28.75;
    this.group.add(mouth);

    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 6), ridgeMaterial);
      tooth.position.set(Math.cos(angle) * 3.65, 28.9, Math.sin(angle) * 3.65);
      tooth.rotation.z = Math.cos(angle) * 0.45;
      tooth.rotation.x = Math.sin(angle) * 0.45;
      this.group.add(tooth);
    }

    this.mouthLight = new THREE.PointLight(0xff7b42, 0, 32);
    this.mouthLight.position.y = 29;
    this.group.add(this.mouthLight);
    this.group.traverse((object) => {
      if (object.isMesh) object.castShadow = true;
    });

    // The ground-level mouth opens first, making room for the body to breach.
    this.mouthAssembly.position.copy(this.target);
    this.mouthAssembly.position.y += 0.25;
    const groundRing = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.8, 12, 40), ridgeMaterial);
    groundRing.rotation.x = Math.PI / 2;
    this.mouthAssembly.add(groundRing);
    const groundMouth = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40), mouthMaterial);
    groundMouth.rotation.x = -Math.PI / 2;
    groundMouth.position.y = -0.08;
    this.mouthAssembly.add(groundMouth);
    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.3, 6), ridgeMaterial);
      tooth.position.set(Math.cos(angle) * 4.6, 0.2, Math.sin(angle) * 4.6);
      tooth.rotation.z = Math.cos(angle) * 0.4;
      tooth.rotation.x = Math.sin(angle) * 0.4;
      this.mouthAssembly.add(tooth);
    }
    this.mouthAssembly.scale.setScalar(0.15);
    this.mouthAssembly.visible = false;

    // A depressed, raised-rim mesh gives the sand a visible crater deformation.
    this.crater.position.copy(this.target);
    this.crater.position.y += 0.06;
    const craterGeometry = new THREE.RingGeometry(0.12, 1, 64, 8);
    const craterPositions = craterGeometry.attributes.position;
    for (let index = 0; index < craterPositions.count; index += 1) {
      const x = craterPositions.getX(index);
      const y = craterPositions.getY(index);
      const radius = Math.hypot(x, y);
      const amount = THREE.MathUtils.clamp((radius - 0.12) / 0.88, 0, 1);
      const depression = -0.75 * (1 - amount) ** 2;
      const rim = 0.32 * Math.exp(-(((amount - 0.82) / 0.13) ** 2));
      craterPositions.setZ(index, depression + rim);
    }
    craterGeometry.rotateX(-Math.PI / 2);
    craterGeometry.computeVertexNormals();
    this.craterMesh = new THREE.Mesh(craterGeometry, new THREE.MeshStandardMaterial({
      color: 0x8c583b,
      roughness: 1,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    }));
    this.craterMesh.renderOrder = 2;
    this.crater.add(this.craterMesh);
    this.craterCore = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 48),
      new THREE.MeshBasicMaterial({
        color: 0x2b1712,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
      }),
    );
    this.craterCore.rotation.x = -Math.PI / 2;
    this.craterCore.position.y = 0.02;
    this.craterCore.renderOrder = 3;
    this.crater.add(this.craterCore);
    this.crater.scale.setScalar(0.2);
    this.crater.visible = false;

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

    this.group.position.set(this.target.x, this.target.y - BODY_RISE, this.target.z);
    scene.add(this.crater, this.mouthAssembly, this.warning, this.group, this.dust);
  }

  updateCrater(strikeAge) {
    const expansion = THREE.MathUtils.clamp(strikeAge / 0.8, 0, 1);
    this.crater.scale.setScalar(0.2 + easeOut(expansion) * 7.8);
    this.crater.visible = strikeAge < 3.4;
    const fade = strikeAge < 2.2 ? 1 : Math.max(0, 1 - (strikeAge - 2.2) / 1.2);
    this.craterMesh.material.opacity = 0.95 * fade;
    this.craterCore.material.opacity = 0.55 * fade;
  }

  updateGroundMouth(strikeAge) {
    const expansion = THREE.MathUtils.clamp(strikeAge / 0.75, 0, 1);
    this.mouthAssembly.scale.setScalar(0.15 + easeOut(expansion) * 1.15);
    this.mouthAssembly.rotation.y = strikeAge * 0.4;
    this.mouthAssembly.position.y = this.target.y + 0.25 - Math.max(0, strikeAge - 1) * 0.8;
    this.mouthAssembly.visible = strikeAge < 1.6;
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
    this.dust.material.opacity = Math.max(0, 0.78 - strikeAge * 0.27);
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
      this.mouthAssembly.visible = false;
      this.crater.visible = false;
      this.dust.visible = false;
      return;
    }

    const strikeAge = age - WARNING_DURATION;
    this.updateCrater(strikeAge);
    this.updateGroundMouth(strikeAge);
    this.updateDust(strikeAge);

    let rise;
    if (strikeAge < 0.35) rise = 0;
    else if (strikeAge < 0.95) rise = easeOut((strikeAge - 0.35) / 0.6);
    else if (strikeAge < 1.8) rise = 1;
    else rise = Math.max(0, 1 - (strikeAge - 1.8) / 1.1);
    this.group.visible = strikeAge >= 0.35 && strikeAge < 3;
    this.group.position.y = this.target.y - BODY_RISE + rise * BODY_RISE;
    this.group.rotation.y = strikeAge * 0.06;
    this.group.rotation.z = Math.sin(strikeAge * 5) * 0.08 * rise;
    this.group.rotation.x = Math.sin(strikeAge * 3) * 0.06 * rise;
    this.mouthLight.intensity = rise * Math.max(0, 1 - strikeAge / 2.5) * 2;
    this.warning.visible = strikeAge < 0.35;
    this.ring.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
    this.innerRing.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
  }

  dispose() {
    this.scene.remove(this.crater, this.mouthAssembly, this.warning, this.group, this.dust);
    for (const root of [this.crater, this.mouthAssembly, this.warning, this.group, this.dust]) {
      root.traverse((object) => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material?.dispose();
      });
    }
  }
}
