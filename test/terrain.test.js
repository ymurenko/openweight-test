import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  arroyoDepthAt,
  createDistantTerrain,
  createRockGeometry,
  createTerrain,
  duneFieldHeightAt,
  distantDuneHeightAt,
  harvesterDuneHeightAt,
  heightAt,
  PLAY_AREA,
  seededRandom,
  windDuneProfile,
  WIND_DIRECTION,
  WORLD_SIZE,
} from '../src/terrain.js';
import { HARVESTER_SITE } from '../src/sites.js';

function harvesterLocalToWorld(x, z = 0) {
  const offset = new THREE.Vector3(x, 0, z).applyMatrix4(
    new THREE.Matrix4().makeRotationY(HARVESTER_SITE.yaw),
  );
  return { x: HARVESTER_SITE.x + offset.x, z: HARVESTER_SITE.z + offset.z };
}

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
  const duneCrest = harvesterLocalToWorld(-28);
  try {
    for (const [x, z] of [[1.3, 2.7], [48, 0], [100, 100], [duneCrest.x, duneCrest.z]]) {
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

test('harvester dune is a broad rise that leaves the landmark placement unchanged', () => {
  const crest = harvesterLocalToWorld(-28);
  const across = harvesterLocalToWorld(-28, 9);
  assert.ok(Math.abs(harvesterDuneHeightAt(crest.x, crest.z) - 6) < 1e-8);
  assert.ok(harvesterDuneHeightAt(across.x, across.z) < 4);
  assert.equal(harvesterDuneHeightAt(HARVESTER_SITE.x, HARVESTER_SITE.z), 0);
  const start = harvesterLocalToWorld(-70);
  const end = harvesterLocalToWorld(-19);
  assert.equal(harvesterDuneHeightAt(start.x, start.z), 0);
  assert.equal(harvesterDuneHeightAt(end.x, end.z), 0);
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

test('M4 dunes have large asymmetric slopes under one prevailing wind', () => {
  const slopes = [];
  let maximum = 0;
  for (let z = -600; z <= 600; z += 40) {
    for (let x = -600; x <= 600; x += 40) {
      maximum = Math.max(maximum, duneFieldHeightAt(x, z));
      const step = 0.5;
      const slope = (duneFieldHeightAt(
        x + WIND_DIRECTION.x * step,
        z + WIND_DIRECTION.z * step,
      ) - duneFieldHeightAt(
        x - WIND_DIRECTION.x * step,
        z - WIND_DIRECTION.z * step,
      )) / (step * 2);
      slopes.push(slope);
    }
  }
  assert.ok(maximum > 20 && maximum < 55, `expected large dunes, got ${maximum}`);
  assert.ok(slopes.some((slope) => slope > 0.12 && slope < 0.35),
    'expected gentle windward slopes');
  assert.ok(slopes.some((slope) => slope < -0.45),
    'expected steep downwind slip faces');
  assert.deepEqual({ ...WIND_DIRECTION }, { x: 0.8, z: 0.6 });
});

test('near terrain uses a slope-masked ripple normal map when supplied', () => {
  const normalMap = new THREE.Texture();
  const terrain = createTerrain({ normalMap });
  try {
    assert.equal(terrain.material.normalMap, normalMap);
    assert.equal(typeof terrain.material.onBeforeCompile, 'function');
    assert.ok(terrain.material.normalScale.x > 0);
    assert.ok(terrain.material.normalScale.x <= 0.2,
      'close-up ripples should remain subtle under low sunlight');
  } finally {
    terrain.geometry.dispose();
    terrain.material.dispose();
  }
});

test('near terrain applies patch modulation only through a flat-ground mask', () => {
  const normalMap = new THREE.Texture();
  const flatPatchMap = new THREE.Texture();
  const terrain = createTerrain({ normalMap, flatPatchMap });
  try {
    assert.equal(terrain.material.defines.USE_FLAT_PATCH_MAP, '');
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_maps>',
    };
    terrain.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.flatPatchMap.value, flatPatchMap);
    assert.match(shader.vertexShader, /vSandWorldPosition/);
    assert.match(shader.fragmentShader, /sandFlatMask/);
    assert.match(shader.fragmentShader, /smoothstep\(0\.015, 0\.07/);
    assert.match(shader.fragmentShader, /sandRippleMask/);
  } finally {
    terrain.geometry.dispose();
    terrain.material.dispose();
    normalMap.dispose();
    flatPatchMap.dispose();
  }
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
