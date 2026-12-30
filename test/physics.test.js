import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DebrisField } from '../src/physics.js';

test('worm debris moves under gravity and collides with the ground', () => {
  const scene = new THREE.Scene();
  const field = new DebrisField(scene);
  field.spawn(new THREE.Vector3(0, 2, 0));
  const burst = field.bursts[0];
  assert.equal(burst.bodies.length, 36);
  assert.equal(burst.mesh.visible, true);

  for (let step = 0; step < 120; step += 1) field.update(1 / 60);
  assert.ok(burst.bodies.some((body) => Math.abs(body.position.x) > 1));
  assert.ok(burst.bodies.every((body) => body.position.y > 1.8));
  assert.ok(burst.bodies.some((body) => body.position.y < 2.5));

  for (let step = 0; step < 150; step += 1) field.update(1 / 60);
  assert.equal(burst.active, false);
  assert.equal(burst.mesh.visible, false);
  field.dispose();
  assert.equal(scene.children.length, 0);
});

test('debris uses a bounded pool and can be reset', () => {
  const scene = new THREE.Scene();
  const field = new DebrisField(scene);
  const position = new THREE.Vector3(4, 3, -2);
  field.spawn(position);
  field.spawn(position);
  field.spawn(position);
  assert.equal(field.bursts.filter((burst) => burst.active).length, 2);
  field.clear();
  assert.ok(field.bursts.every((burst) => !burst.active && !burst.mesh.visible));
  field.dispose();
});
