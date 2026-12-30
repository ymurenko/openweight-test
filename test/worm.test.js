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

test('continuous sandworm body has surface detail and inward-pointing mouth teeth', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(worm.ring.geometry.parameters.outerRadius, ATTACK_RADIUS);
  assert.ok(worm.body.geometry.attributes.position.count > 1000);
  assert.ok(worm.body.geometry.index.count > 3000);
  assert.ok(worm.body.material.bumpMap);
  assert.equal(worm.body.material.flatShading, false);

  assert.ok(worm.head.getObjectByName('head-collar'));
  const mouthRim = worm.head.getObjectByName('mouth-rim');
  const rimRadius = mouthRim.geometry.parameters.radius + mouthRim.geometry.parameters.tube;
  assert.ok(rimRadius < ATTACK_RADIUS);

  const teeth = worm.head.children.filter((object) => object.name.startsWith('mouth-tooth-'));
  assert.equal(teeth.length, 28);
  for (const tooth of teeth) {
    assert.equal(tooth.geometry.type, 'ConeGeometry');
    const direction = new THREE.Vector3(0, 1, 0).applyQuaternion(tooth.quaternion);
    const outward = new THREE.Vector3(tooth.position.x, 0, tooth.position.z).normalize();
    assert.ok(direction.dot(outward) < 0);
  }

  worm.dispose();
});

test('sandworm pose articulates and visuals clean up their scene objects', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(scene.children.length, 3);
  assert.ok(POP_UP_HEIGHT / FULL_POP_UP_HEIGHT > 0.5);

  worm.update(0);
  assert.equal(worm.warning.visible, true);
  assert.equal(worm.group.visible, false);

  worm.update(WARNING_DURATION + 0.5);
  assert.equal(worm.group.visible, true);
  assert.equal(worm.dust.visible, true);
  const firstPose = Float32Array.from(worm.body.geometry.attributes.position.array);

  worm.update(WARNING_DURATION + 0.8);
  assert.notDeepEqual(worm.body.geometry.attributes.position.array, firstPose);
  assert.ok(Array.from(worm.body.geometry.attributes.position.array).every(Number.isFinite));
  assert.ok(Array.from(worm.dustGeometry.attributes.position.array).every(Number.isFinite));

  worm.update(ATTACK_DURATION);
  worm.dispose();
  assert.equal(scene.children.length, 0);
});
