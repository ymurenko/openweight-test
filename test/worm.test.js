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

test('continuous sandworm body has a conical throat and four thin tooth layers', () => {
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
  const rimRadius = mouthRim.geometry.parameters.radius + mouthRim.geometry.parameters.tube;
  assert.ok(rimRadius < ATTACK_RADIUS);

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

test('sandworm contracts its throat after rising and cleans up its scene objects', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(scene.children.length, 3);
  assert.ok(Math.abs(POP_UP_HEIGHT / FULL_POP_UP_HEIGHT - 0.31) < 1e-6);
  assert.equal(worm.mouthAssembly.scale.x, 1);

  worm.update(0);
  assert.equal(worm.warning.visible, true);
  assert.equal(worm.group.visible, false);
  assert.equal(worm.mouthAssembly.scale.x, 1);

  worm.update(WARNING_DURATION + 0.5);
  assert.equal(worm.group.visible, true);
  assert.equal(worm.dust.visible, true);
  assert.equal(worm.mouthAssembly.scale.x, 1);
  const firstPose = Float32Array.from(worm.body.geometry.attributes.position.array);

  worm.update(WARNING_DURATION + 0.8);
  assert.notDeepEqual(worm.body.geometry.attributes.position.array, firstPose);
  assert.equal(worm.mouthAssembly.scale.x, 1);

  worm.update(WARNING_DURATION + 1.9);
  assert.ok(worm.mouthAssembly.scale.x < 0.1);
  assert.equal(worm.mouthAssembly.scale.x, worm.mouthAssembly.scale.z);
  assert.ok(worm.mouthAssembly.scale.y < 1);
  assert.ok(Array.from(worm.body.geometry.attributes.position.array).every(Number.isFinite));
  assert.ok(Array.from(worm.dustGeometry.attributes.position.array).every(Number.isFinite));

  worm.update(ATTACK_DURATION);
  worm.dispose();
  assert.equal(scene.children.length, 0);
});
