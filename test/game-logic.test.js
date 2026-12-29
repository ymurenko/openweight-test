import test from 'node:test';
import assert from 'node:assert/strict';
import { attackHitsPlayer, clamp, horizontalDistance, movementDirection } from '../src/game-logic.js';

test('movement is relative to the view direction', () => {
  assert.deepEqual(movementDirection(new Set(['KeyW']), 0), { x: 0, z: -1 });
  assert.deepEqual(movementDirection(new Set(['KeyD']), 0), { x: 1, z: 0 });
  const diagonal = movementDirection(new Set(['KeyW', 'KeyD']), 0);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-10);
});

test('movement stops when no direction keys are pressed', () => {
  assert.deepEqual(movementDirection(new Set(), 1.2), { x: 0, z: 0 });
});

test('attack collision uses horizontal distance and respects dodge invulnerability', () => {
  const player = { x: 0, z: 0 };
  const target = { x: 3, z: 4 };
  assert.equal(horizontalDistance(player, target), 5);
  assert.equal(attackHitsPlayer(player, target, 5), true);
  assert.equal(attackHitsPlayer(player, target, 4.9), false);
  assert.equal(attackHitsPlayer(player, target, 5, true), false);
});

test('clamp keeps the player inside the play area', () => {
  assert.equal(clamp(-120, -102, 102), -102);
  assert.equal(clamp(120, -102, 102), 102);
  assert.equal(clamp(12, -102, 102), 12);
});
