import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDistantTerrain,
  createRockGeometry,
  heightAt,
  PLAY_AREA,
  seededRandom,
  WORLD_SIZE,
} from '../src/terrain.js';

test('terrain height is deterministic and finite', () => {
  for (const [x, z] of [[0, 0], [18, -42], [100, 100], [-73, 21]]) {
    assert.equal(heightAt(x, z), heightAt(x, z));
    assert.ok(Number.isFinite(heightAt(x, z)));
  }
});

test('seeded random produces repeatable scenery', () => {
  const first = seededRandom(42);
  const second = seededRandom(42);
  for (let index = 0; index < 5; index += 1) assert.equal(first(), second());
});

test('the world includes distant terrain and irregular rock geometry', () => {
  assert.ok(WORLD_SIZE >= 500);
  assert.ok(PLAY_AREA >= 200);
  const distantTerrain = createDistantTerrain();
  const rockGeometry = createRockGeometry();
  assert.ok(distantTerrain.geometry.attributes.position.count > 1000);
  assert.ok(rockGeometry.attributes.position.count > 100);
  assert.ok(Array.from(distantTerrain.geometry.attributes.position.array).every(Number.isFinite));
  assert.ok(Array.from(rockGeometry.attributes.position.array).every(Number.isFinite));
  distantTerrain.geometry.dispose();
  distantTerrain.material.dispose();
  rockGeometry.dispose();
});
