import * as THREE from 'three';
import { Body, Plane, Sphere, Vec3, World } from 'cannon-es';
import { seededRandom } from './terrain.js';

const DEBRIS_COUNT = 36;
const BURST_COUNT = 2;
const BURST_LIFETIME = 4;
const BASE_RADIUS = 0.16;

class DebrisBurst {
  constructor(scene) {
    this.scene = scene;
    this.world = new World({ gravity: new Vec3(0, -9.82, 0) });
    this.world.allowSleep = true;
    this.ground = new Body({ mass: 0 });
    this.ground.addShape(new Plane());
    this.ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.ground);

    this.bodies = [];
    this.radii = [];
    for (let index = 0; index < DEBRIS_COUNT; index += 1) {
      const body = new Body({
        mass: 0.35,
        linearDamping: 0.18,
        angularDamping: 0.25,
      });
      body.addShape(new Sphere(BASE_RADIUS));
      this.world.addBody(body);
      this.bodies.push(body);
      this.radii.push(BASE_RADIUS);
    }

    this.geometry = new THREE.DodecahedronGeometry(BASE_RADIUS, 0);
    this.material = new THREE.MeshStandardMaterial({
      color: 0x8b5a3c,
      roughness: 1,
      flatShading: true,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, DEBRIS_COUNT);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.dummy = new THREE.Object3D();
    this.active = false;
    this.age = 0;
    scene.add(this.mesh);
  }

  spawn(position, random) {
    this.active = true;
    this.age = 0;
    this.mesh.visible = true;
    this.ground.position.set(position.x, position.y - 0.08, position.z);
    this.ground.updateAABB();

    for (let index = 0; index < this.bodies.length; index += 1) {
      const body = this.bodies[index];
      const angle = random() * Math.PI * 2;
      const speed = 1.5 + random() * 5;
      const radius = BASE_RADIUS * (0.65 + random() * 1.1);
      this.radii[index] = radius;
      body.shapes[0].radius = radius;
      body.position.set(
        position.x + Math.cos(angle) * random() * 0.8,
        position.y + 0.35 + random() * 0.5,
        position.z + Math.sin(angle) * random() * 0.8,
      );
      body.velocity.set(Math.cos(angle) * speed, 4 + random() * 6, Math.sin(angle) * speed);
      body.angularVelocity.set(
        (random() - 0.5) * 12,
        (random() - 0.5) * 12,
        (random() - 0.5) * 12,
      );
      body.quaternion.setFromEuler(random() * Math.PI, random() * Math.PI, random() * Math.PI);
      body.updateMassProperties();
      body.updateBoundingRadius();
      body.wakeUp();
    }
    this.syncMeshes();
  }

  syncMeshes() {
    for (let index = 0; index < this.bodies.length; index += 1) {
      const body = this.bodies[index];
      this.dummy.position.set(body.position.x, body.position.y, body.position.z);
      this.dummy.quaternion.set(
        body.quaternion.x,
        body.quaternion.y,
        body.quaternion.z,
        body.quaternion.w,
      );
      this.dummy.scale.setScalar(this.radii[index] / BASE_RADIUS);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(index, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    if (!this.active) return;
    this.age += dt;
    if (this.age >= BURST_LIFETIME) {
      this.active = false;
      this.mesh.visible = false;
      return;
    }
    this.world.step(1 / 60, dt, 3);
    this.syncMeshes();
  }

  clear() {
    this.active = false;
    this.mesh.visible = false;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class DebrisField {
  constructor(scene) {
    this.random = seededRandom(2026);
    this.bursts = Array.from({ length: BURST_COUNT }, () => new DebrisBurst(scene));
  }

  spawn(position) {
    const available = this.bursts.find((burst) => !burst.active);
    const burst = available || this.bursts.reduce((oldest, candidate) => (
      candidate.age > oldest.age ? candidate : oldest
    ));
    burst.spawn(position, this.random);
  }

  update(dt) {
    for (const burst of this.bursts) burst.update(dt);
  }

  clear() {
    for (const burst of this.bursts) burst.clear();
  }

  dispose() {
    for (const burst of this.bursts) burst.dispose();
  }
}
