import * as THREE from 'three';
import { heightAt } from './terrain.js';

export const WARNING_DURATION = 3.2;
export const ATTACK_DURATION = 5.8;
export const ATTACK_RADIUS = 5.4;

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...options });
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

    const bodyMaterial = makeMaterial(0x4b2d25);
    const ridgeMaterial = makeMaterial(0x76503a);
    const mouthMaterial = makeMaterial(0x1c1110);
    for (let index = 0; index < 7; index += 1) {
      const radius = 2.25 - index * 0.1;
      const segment = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius, 2.5, 12), index % 2 ? ridgeMaterial : bodyMaterial);
      segment.position.y = 1.25 + index * 2.35;
      segment.castShadow = true;
      this.group.add(segment);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(1.65, 16, 12), bodyMaterial);
    head.scale.set(1, 0.8, 1);
    head.position.y = 16.1;
    this.group.add(head);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.32, 8, 24), mouthMaterial);
    mouth.rotation.x = Math.PI / 2;
    mouth.position.y = 16.65;
    this.group.add(mouth);

    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.75, 5), ridgeMaterial);
      tooth.position.set(Math.cos(angle) * 1.25, 16.8, Math.sin(angle) * 1.25);
      tooth.rotation.z = Math.cos(angle) * 0.35;
      tooth.rotation.x = Math.sin(angle) * 0.35;
      this.group.add(tooth);
    }

    this.group.position.set(this.target.x, this.target.y - 18, this.target.z);
    scene.add(this.warning, this.group);
  }

  update(age) {
    const warningProgress = Math.min(age / WARNING_DURATION, 1);
    const isWarning = age < WARNING_DURATION;
    this.warning.visible = isWarning;
    this.ring.scale.setScalar(1 + Math.sin(age * 9) * 0.035);
    this.ring.material.opacity = 0.55 + warningProgress * 0.4;
    this.disk.material.opacity = 0.06 + warningProgress * 0.12;

    if (isWarning) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const strikeAge = age - WARNING_DURATION;
    let rise;
    if (strikeAge < 0.5) rise = 1 - (1 - strikeAge / 0.5) ** 3;
    else if (strikeAge < 1.5) rise = 1;
    else rise = Math.max(0, 1 - (strikeAge - 1.5) / 0.8);
    this.group.position.y = this.target.y - 18 + rise * 18;
    this.group.rotation.z = Math.sin(strikeAge * 8) * 0.035 * rise;
    this.warning.visible = strikeAge < 0.35;
    this.ring.material.opacity = Math.max(0, 0.9 - strikeAge * 2);
  }

  dispose() {
    this.scene.remove(this.warning, this.group);
    for (const root of [this.warning, this.group]) {
      root.traverse((object) => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material?.dispose();
      });
    }
  }
}
