import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  arroyoDepthAt,
  createDistantTerrain,
  createRockGeometry,
  createTerrain,
  distantDuneHeightAt,
  heightAt,
  PLAY_AREA,
  seededRandom,
  windDuneProfile,
  WORLD_SIZE,
} from '../src/terrain.js';

test('M3 expands each playable dimension threefold and moves the distant ring outward', () => {
  assert.equal(WORLD_SIZE, 1560);
  assert.equal(PLAY_AREA, 660);
  assert.equal(WORLD_SIZE / 2, 780);
  assert.ok(WORLD_SIZE / 2 > PLAY_AREA);
});

test('terrain height is deterministic and finite', () => {
  for (const [x, z] of [[0, 0], [18, -42], [100, 100], [-73, 21]]) {
    assert.equal(heightAt(x, z), heightAt(x, z));
    assert.ok(Number.isFinite(heightAt(x, z)));
  }
});

test('height sampling follows the rendered terrain triangles', () => {
  const terrain = createTerrain();
  const raycaster = new THREE.Raycaster();
  try {
    for (const [x, z] of [[1.3, 2.7], [48, 0], [100, 100]]) {
      raycaster.set(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0));
      const hit = raycaster.intersectObject(terrain, false)[0];
      assert.ok(hit, `expected terrain hit at ${x}, ${z}`);
      assert.ok(Math.abs(heightAt(x, z) - hit.point.y) < 1e-5);
    }
  } finally {
    terrain.geometry.dispose();
    terrain.material.dispose();
  }
});

test('distant terrain does not overlap the playable sand surface', () => {
  const terrain = createTerrain();
  const distantTerrain = createDistantTerrain();
  const raycaster = new THREE.Raycaster();
  try {
    for (const [x, z] of [[0, 0], [200, -200], [-220, 220], [PLAY_AREA, 0]]) {
      raycaster.set(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0));
      assert.equal(raycaster.intersectObject(distantTerrain, false).length, 0);
      const hit = raycaster.intersectObject(terrain, false)[0];
      assert.ok(hit, `expected playable terrain hit at ${x}, ${z}`);
      assert.ok(Math.abs(heightAt(x, z) - hit.point.y) < 1e-5);
    }
  } finally {
    terrain.geometry.dispose();
    terrain.material.dispose();
    distantTerrain.geometry.dispose();
    distantTerrain.material.dispose();
  }
});

test('distant terrain aligns with playable terrain along shared edges', () => {
  const terrain = createTerrain();
  const distantTerrain = createDistantTerrain();
  const raycaster = new THREE.Raycaster();
  const half = WORLD_SIZE / 2;
  try {
    for (const side of ['north', 'south', 'east', 'west']) {
      for (let index = 0; index < 17; index += 1) {
        const offset = -half + (index + 0.37) * (WORLD_SIZE / 17);
        const x = side === 'north' || side === 'south'
          ? offset
          : side === 'east' ? half : -half;
        const z = side === 'north' ? -half
          : side === 'south' ? half : offset;
        raycaster.set(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0));
        const nearHit = raycaster.intersectObject(terrain, false)[0];
        const farHit = raycaster.intersectObject(distantTerrain, false)[0];
        assert.ok(nearHit && farHit, `expected both meshes at ${side} edge`);
        assert.ok(Math.abs(nearHit.point.y - farHit.point.y) < 1e-4,
          `seam mismatch at ${side} edge ${offset}: ${nearHit.point.y} vs ${farHit.point.y}`);
      }
    }
  } finally {
    terrain.geometry.dispose();
    terrain.material.dispose();
    distantTerrain.geometry.dispose();
    distantTerrain.material.dispose();
  }
});

test('distant dunes are low, broad, and confined to the surrounding terrain', () => {
  assert.ok(distantDuneHeightAt(1180, -120) > 20);
  assert.ok(distantDuneHeightAt(1180, -120) < 60);
  assert.equal(distantDuneHeightAt(1480, -120), 0);
  assert.equal(distantDuneHeightAt(0, 0), 0);
  for (const [x, z] of [[1180, -120], [-1180, 160], [180, 1200], [1100, 1050]]) {
    assert.ok(Number.isFinite(distantDuneHeightAt(x, z)));
  }
});

test('arroyos carve shallow winding channels with soft edges', () => {
  assert.ok(arroyoDepthAt(48, 0) > 1.5);
  assert.equal(arroyoDepthAt(55, 0), 0);
  assert.ok(arroyoDepthAt(0, -64) > 1.4);
  assert.equal(arroyoDepthAt(48, 0), arroyoDepthAt(48, 0));
});

test('dune profile has a long windward rise and a short lee face', () => {
  assert.equal(windDuneProfile(0), 0);
  assert.equal(windDuneProfile(0.72), 1);
  assert.equal(windDuneProfile(1), 0);
  assert.ok(windDuneProfile(0.54) > windDuneProfile(0.9));
  assert.equal(windDuneProfile(-0.25), windDuneProfile(0.75));
});

test('near terrain has enough resolution for colored dune detail', () => {
  const terrain = createTerrain();
  assert.ok(terrain.geometry.attributes.position.count > 50000);
  assert.equal(terrain.geometry.attributes.color.count, terrain.geometry.attributes.position.count);
  assert.ok(Array.from(terrain.geometry.attributes.position.array).every(Number.isFinite));
  terrain.geometry.dispose();
  terrain.material.dispose();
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
