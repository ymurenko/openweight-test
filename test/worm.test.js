import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ATTACK_DURATION,
  ATTACK_RADIUS,
  FULL_POP_UP_HEIGHT,
  POP_UP_HEIGHT,
  SandwormVisual,
  WARNING_DURATION,
} from '../src/worm.js';

test('continuous sandworm body has a wide conical throat and four thin tooth layers', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(worm.ring.geometry.parameters.outerRadius, ATTACK_RADIUS);
  assert.ok(worm.body.geometry.attributes.position.count > 1000);
  assert.ok(worm.body.geometry.index.count > 3000);
  assert.ok(worm.body.material.bumpMap);
  assert.equal(worm.body.material.flatShading, false);

  const headCollar = worm.head.getObjectByName('head-collar');
  assert.equal(headCollar.geometry.type, 'RingGeometry');
  assert.ok(headCollar.geometry.parameters.innerRadius > 0);
  const throat = worm.mouthAssembly.getObjectByName('conical-throat');
  assert.ok(throat);
  assert.equal(throat.geometry.type, 'ConeGeometry');
  assert.ok(throat.geometry.parameters.height > 0);
  assert.equal(throat.geometry.parameters.openEnded, true);
  assert.equal(worm.head.getObjectByName('throat-base').geometry.type, 'CircleGeometry');
  const mouthRim = worm.head.getObjectByName('mouth-rim');
  const openingRadius = mouthRim.geometry.parameters.radius - mouthRim.geometry.parameters.tube;
  assert.ok(Math.abs(openingRadius - throat.geometry.parameters.radius) < 1e-6);
  const rimRadius = mouthRim.geometry.parameters.radius + mouthRim.geometry.parameters.tube;
  assert.ok(rimRadius < ATTACK_RADIUS);

  // Measure at rest so the body's idle pulse does not alter the reference width.
  worm.updateBodyPose(0, 0);
  const positions = worm.body.geometry.attributes.position;
  const topRingStart = positions.count - 32;
  let centerX = 0;
  let centerZ = 0;
  for (let index = topRingStart; index < positions.count; index += 1) {
    centerX += positions.getX(index);
    centerZ += positions.getZ(index);
  }
  centerX /= 32;
  centerZ /= 32;
  let topBodyRadius = 0;
  for (let index = topRingStart; index < positions.count; index += 1) {
    topBodyRadius += Math.hypot(positions.getX(index) - centerX, positions.getZ(index) - centerZ);
  }
  topBodyRadius /= 32;
  assert.ok(Math.abs((openingRadius * 2) / (topBodyRadius * 2) - 0.9) < 1e-6);

  const teeth = [];
  worm.mouthAssembly.traverse((object) => {
    if (object.name.startsWith('mouth-tooth-')) teeth.push(object);
  });
  assert.equal(teeth.length, 88);
  assert.deepEqual([...new Set(teeth.map((tooth) => tooth.userData.layer))].sort(), [0, 1, 2, 3]);
  for (const tooth of teeth) {
    assert.equal(tooth.geometry.type, 'ConeGeometry');
    assert.ok(tooth.geometry.parameters.radius / tooth.geometry.parameters.height < 0.2);
    const direction = new THREE.Vector3(0, 1, 0).applyQuaternion(tooth.quaternion);
    const outward = new THREE.Vector3(tooth.position.x, 0, tooth.position.z).normalize();
    assert.ok(direction.dot(outward) < 0);
    assert.ok(direction.y < 0);
  }

  worm.dispose();
});

test('sandworm keeps its mouth static and cleans up its scene objects', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(scene.children.length, 3);
  assert.ok(Math.abs(POP_UP_HEIGHT / FULL_POP_UP_HEIGHT - 0.31) < 1e-6);
  assert.equal(typeof worm.updateMouthClosure, 'undefined');
  const assertMouthStatic = () => {
    assert.equal(worm.mouthAssembly.scale.x, 1);
    assert.equal(worm.mouthAssembly.scale.y, 1);
    assert.equal(worm.mouthAssembly.scale.z, 1);
  };
  assertMouthStatic();

  worm.update(0);
  assert.equal(worm.warning.visible, true);
  assert.equal(worm.group.visible, false);
  assertMouthStatic();

  worm.update(WARNING_DURATION + 0.5);
  assert.equal(worm.group.visible, true);
  assert.equal(worm.dust.visible, true);
  assertMouthStatic();
  const firstPose = Float32Array.from(worm.body.geometry.attributes.position.array);

  worm.update(WARNING_DURATION + 0.8);
  assert.notDeepEqual(worm.body.geometry.attributes.position.array, firstPose);
  assertMouthStatic();

  worm.update(WARNING_DURATION + 1.9);
  assertMouthStatic();
  assert.ok(Array.from(worm.body.geometry.attributes.position.array).every(Number.isFinite));
  assert.ok(Array.from(worm.dustGeometry.attributes.position.array).every(Number.isFinite));

  worm.update(ATTACK_DURATION);
  worm.dispose();
  assert.equal(scene.children.length, 0);
});
