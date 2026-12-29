import test from 'node:test';
import assert from 'node:assert/strict';
import { heightAt, seededRandom } from '../src/terrain.js';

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
