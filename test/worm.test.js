import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ATTACK_DURATION,
  FULL_POP_UP_HEIGHT,
  POP_UP_HEIGHT,
  SandwormVisual,
  WARNING_DURATION,
} from '../src/worm.js';

test('sandworm body matches the warning ring and has inward-pointing mouth teeth', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  const wormWidth = new THREE.Box3().setFromObject(worm.group).getSize(new THREE.Vector3()).x;
  const warningWidth = worm.ring.geometry.parameters.outerRadius * 2;
  assert.ok(Math.abs(wormWidth - warningWidth) < 1e-6);

  const topBody = worm.group.getObjectByName('body-segment-9');
  assert.equal(topBody.geometry.parameters.radiusBottom, warningWidth / 2);
  const mouthRim = worm.group.getObjectByName('mouth-rim');
  const rimRadius = mouthRim.geometry.parameters.radius + mouthRim.geometry.parameters.tube;
  assert.ok(rimRadius < topBody.geometry.parameters.radiusTop);

  const teeth = worm.group.children.filter((object) => object.name.startsWith('mouth-tooth-'));
  assert.equal(teeth.length, 28);
  for (const tooth of teeth) {
    assert.equal(tooth.geometry.type, 'ConeGeometry');
    const direction = new THREE.Vector3(0, 1, 0).applyQuaternion(tooth.quaternion);
    const outward = new THREE.Vector3(tooth.position.x, 0, tooth.position.z).normalize();
    assert.ok(direction.dot(outward) < 0);
  }

  worm.dispose();
});

test('sandworm visuals animate and clean up their scene objects', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(scene.children.length, 3);
  assert.equal(POP_UP_HEIGHT / FULL_POP_UP_HEIGHT, 0.3);

  worm.update(0);
  assert.equal(worm.warning.visible, true);
  assert.equal(worm.group.visible, false);

  worm.update(WARNING_DURATION + 0.5);
  assert.equal(worm.group.visible, true);
  assert.equal(worm.dust.visible, true);
  assert.ok(worm.dustGeometry.attributes.position.array.every(Number.isFinite));

  worm.update(ATTACK_DURATION);
  worm.dispose();
  assert.equal(scene.children.length, 0);
});
