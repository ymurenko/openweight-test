import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ATTACK_DURATION, SandwormVisual, WARNING_DURATION } from '../src/worm.js';

test('sandworm visuals animate and clean up their scene objects', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  assert.equal(scene.children.length, 5);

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
