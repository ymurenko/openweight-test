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

test('continuous sandworm body has three tooth layers and inward-pointing teeth', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(worm.ring.geometry.parameters.outerRadius, ATTACK_RADIUS);
  assert.ok(worm.body.geometry.attributes.position.count > 1000);
  assert.ok(worm.body.geometry.index.count > 3000);
  assert.ok(worm.body.material.bumpMap);
  assert.equal(worm.body.material.flatShading, false);

  assert.ok(worm.head.getObjectByName('head-collar'));
  assert.ok(worm.jawLeft.getObjectByName('jaw-left-plate'));
  assert.ok(worm.jawRight.getObjectByName('jaw-right-plate'));
  const mouthRim = worm.head.getObjectByName('mouth-rim');
  const rimRadius = mouthRim.geometry.parameters.radius + mouthRim.geometry.parameters.tube;
  assert.ok(rimRadius < ATTACK_RADIUS);

  const teeth = [];
  worm.head.traverse((object) => {
    if (object.name.startsWith('mouth-tooth-')) teeth.push(object);
  });
  assert.equal(teeth.length, 70);
  assert.deepEqual([...new Set(teeth.map((tooth) => tooth.userData.layer))].sort(), [0, 1, 2]);
  for (const tooth of teeth) {
    assert.equal(tooth.geometry.type, 'ConeGeometry');
    const direction = new THREE.Vector3(0, 1, 0).applyQuaternion(tooth.quaternion);
    const outward = new THREE.Vector3(tooth.position.x, tooth.position.y, 0).normalize();
    assert.ok(direction.dot(outward) < 0);
  }

  worm.dispose();
});

test('sandworm closes its mouth after rising and cleans up its scene objects', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(scene.children.length, 3);
  assert.ok(Math.abs(POP_UP_HEIGHT / FULL_POP_UP_HEIGHT - 0.31) < 1e-6);

  worm.update(0);
  assert.equal(worm.warning.visible, true);
  assert.equal(worm.group.visible, false);
  assert.ok(worm.jawLeft.rotation.y > 1);

  worm.update(WARNING_DURATION + 0.5);
  assert.equal(worm.group.visible, true);
  assert.equal(worm.dust.visible, true);
  assert.ok(worm.jawLeft.rotation.y > 1);
  const firstPose = Float32Array.from(worm.body.geometry.attributes.position.array);

  worm.update(WARNING_DURATION + 0.8);
  assert.notDeepEqual(worm.body.geometry.attributes.position.array, firstPose);
  assert.ok(worm.jawLeft.rotation.y > 1);

  worm.update(WARNING_DURATION + 1.9);
  assert.ok(Math.abs(worm.jawLeft.rotation.y) < 1e-6);
  assert.ok(Math.abs(worm.jawRight.rotation.y) < 1e-6);
  assert.ok(Array.from(worm.body.geometry.attributes.position.array).every(Number.isFinite));
  assert.ok(Array.from(worm.dustGeometry.attributes.position.array).every(Number.isFinite));

  worm.update(ATTACK_DURATION);
  worm.dispose();
  assert.equal(scene.children.length, 0);
});
