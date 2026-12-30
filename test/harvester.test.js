import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  HARVESTER_LENGTH,
  HARVESTER_SITE,
  createCrashedHarvester,
  makeHarvesterHull,
  normalizeHarvesterModel,
} from '../src/harvester.js';
import { createEnvironment } from '../src/environment.js';
import { heightAt } from '../src/terrain.js';
import {
  attackHasLineOfSight,
  jumpPlayer,
  updatePlayerMotion,
} from '../src/game-logic.js';

function createSourceModel() {
  const source = new THREE.Group();
  source.add(new THREE.Mesh(
    new THREE.BoxGeometry(4, 2, 2),
    new THREE.MeshStandardMaterial(),
  ));
  return source;
}

function disposeObject(root) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
    else if (object.material) materials.add(object.material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

test('harvester glTF is centered, scaled, and grounded at its local origin', () => {
  const template = normalizeHarvesterModel(createSourceModel());
  try {
    template.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(template);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(size.x - HARVESTER_LENGTH) < 1e-5);
    assert.ok(Math.abs(center.x) < 1e-5);
    assert.ok(Math.abs(center.z) < 1e-5);
    assert.ok(Math.abs(bounds.min.y) < 1e-5);
  } finally {
    disposeObject(template);
  }
});

test('crashed harvester placement follows terrain and creates a finite oriented hull', () => {
  const template = normalizeHarvesterModel(createSourceModel());
  const { group, colliders } = createCrashedHarvester(template, {
    site: { x: 10, z: 20, yaw: 0.4, pitch: -0.1, roll: 0.2, bury: 1.5 },
    heightAt: () => 5,
  });
  try {
    assert.equal(group.name, 'crashed-spice-harvester');
    assert.equal(group.userData.landmark, 'crashed-spice-harvester');
    assert.deepEqual(group.position.toArray(), [10, 3.5, 20]);
    assert.equal(colliders.length, 1);
    assert.equal(colliders[0].triangles.length, 12 * 9);
    assert.ok(colliders[0].triangles.every(Number.isFinite));
    assert.ok(colliders[0].minY < group.position.y);
    assert.ok(colliders[0].maxY > group.position.y);
  } finally {
    disposeObject(group);
    disposeObject(template);
  }
});

test('harvester hull provides landing support to the existing movement solver', () => {
  const hull = makeHarvesterHull(
    new THREE.Matrix4(),
    new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 4, 2)),
  );
  const player = {
    position: new THREE.Vector3(0, 10, 0),
    verticalVelocity: -10,
    grounded: false,
  };
  updatePlayerMotion(player, {
    dt: 0.5,
    direction: { x: 0, z: 0 },
    speed: 0,
    colliders: [hull],
    heightAt: () => 0,
  });
  assert.equal(player.position.y, 4);
  assert.equal(player.grounded, true);
  assert.equal(player.verticalVelocity, 0);
});

test('a grounded jump can land on top of a low harvester hull', () => {
  const hull = makeHarvesterHull(
    new THREE.Matrix4(),
    new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2.5, 2)),
  );
  const player = {
    position: new THREE.Vector3(0, 0, 3.5),
    verticalVelocity: 0,
    grounded: true,
  };
  assert.equal(jumpPlayer(player), true);
  let landedOnTop = false;
  for (let frame = 0; frame < 360; frame += 1) {
    const direction = player.position.z > 0 ? { x: 0, z: -1 } : { x: 0, z: 0 };
    updatePlayerMotion(player, {
      dt: 1 / 60,
      direction,
      speed: 3,
      colliders: [hull],
      heightAt: () => 0,
    });
    if (player.grounded && player.position.y >= 2.4) {
      landedOnTop = true;
      break;
    }
    if (frame > 60 && player.grounded && player.position.y < 1) break;
  }
  assert.equal(landedOnTop, true);
  assert.ok(Math.abs(player.position.y - 2.5) < 1e-8);
});

test('a grounded jump can land on a low tilted harvester hull', () => {
  const matrix = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(-0.09, -0.65, 0.16),
  );
  const hull = makeHarvesterHull(
    matrix,
    new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2, 2)),
  );
  const start = new THREE.Vector3(0, 0, 3.5).applyMatrix4(matrix);
  const center = new THREE.Vector3(0, 0, 0).applyMatrix4(matrix);
  const direction = new THREE.Vector3(center.x - start.x, 0, center.z - start.z).normalize();
  const player = {
    position: new THREE.Vector3(start.x, 0, start.z),
    verticalVelocity: 0,
    grounded: true,
  };
  assert.equal(jumpPlayer(player), true);
  let landedOnTop = false;
  for (let frame = 0; frame < 360; frame += 1) {
    updatePlayerMotion(player, {
      dt: 1 / 60,
      direction: { x: direction.x, z: direction.z },
      speed: 3,
      colliders: [hull],
      heightAt: () => 0,
    });
    if (player.grounded && player.position.y > 1) {
      landedOnTop = true;
      break;
    }
    if (frame > 60 && player.grounded && player.position.y < 0.5) break;
  }
  assert.equal(landedOnTop, true);
});

test('a closed hull allows entry above a lower roof edge', () => {
  const matrix = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(-0.09, -0.65, 0.16),
  );
  const hull = makeHarvesterHull(
    matrix,
    new THREE.Box3(
      new THREE.Vector3(-21, 0, -14.0275),
      new THREE.Vector3(21, 11.867, 14.0275),
    ),
  );
  const start = new THREE.Vector3(-21.2, 0, 0).applyMatrix4(matrix);
  const center = new THREE.Vector3().applyMatrix4(matrix);
  const direction = new THREE.Vector3(center.x - start.x, 0, center.z - start.z).normalize();
  const player = {
    position: new THREE.Vector3(start.x, 10, start.z),
    verticalVelocity: 0,
    grounded: false,
  };
  const distance = () => Math.hypot(player.position.x - center.x, player.position.z - center.z);
  const before = distance();
  updatePlayerMotion(player, {
    dt: 1 / 60,
    direction: { x: direction.x, z: direction.z },
    speed: 6.5,
    colliders: [hull],
    heightAt: () => 0,
  });
  assert.ok(distance() < before - 0.01);
});

test('approach rocks form a jump route onto the harvester roof', () => {
  const environment = createEnvironment({ rockTextures: {} });
  try {
    const approachMesh = environment.getObjectByName('harvester-approach-rocks');
    const approach = environment.userData.rockColliders.slice(-approachMesh.count);
    const placement = new THREE.Object3D();
    placement.position.set(
      HARVESTER_SITE.x,
      heightAt(HARVESTER_SITE.x, HARVESTER_SITE.z) - HARVESTER_SITE.bury,
      HARVESTER_SITE.z,
    );
    placement.rotation.order = 'YXZ';
    placement.rotation.set(HARVESTER_SITE.pitch, HARVESTER_SITE.yaw, HARVESTER_SITE.roll);
    placement.updateMatrixWorld(true);
    const hull = makeHarvesterHull(
      placement.matrixWorld,
      new THREE.Box3(
        new THREE.Vector3(-21, 0, -14.0275),
        new THREE.Vector3(21, 11.867, 14.0275),
      ),
    );
    const colliders = [...environment.userData.rockColliders, hull];
    const roofPoint = new THREE.Vector3(-18, 0, 0).applyMatrix4(placement.matrixWorld);

    // Ask the real movement solver where the rear roof supports a falling player.
    const roofProbe = {
      position: new THREE.Vector3(roofPoint.x, 30, roofPoint.z),
      verticalVelocity: 0,
      grounded: false,
    };
    for (let frame = 0; frame < 600 && !roofProbe.grounded; frame += 1) {
      updatePlayerMotion(roofProbe, {
        dt: 1 / 60,
        direction: { x: 0, z: 0 },
        speed: 0,
        colliders: [hull],
        heightAt: () => -Infinity,
      });
    }
    assert.equal(roofProbe.grounded, true);

    const targets = approach.map((collider, index) => {
      const matrix = new THREE.Matrix4();
      approachMesh.getMatrixAt(index, matrix);
      const position = new THREE.Vector3().setFromMatrixPosition(matrix);
      return { x: position.x, z: position.z, y: collider.maxY };
    });
    targets.push({ x: roofPoint.x, z: roofPoint.z, y: roofProbe.position.y });

    const rotation = new THREE.Matrix4().makeRotationY(HARVESTER_SITE.yaw);
    const startOffset = new THREE.Vector3(-66, 0, 0).applyMatrix4(rotation);
    const startX = HARVESTER_SITE.x + startOffset.x;
    const startZ = HARVESTER_SITE.z + startOffset.z;
    const player = {
      position: new THREE.Vector3(startX, heightAt(startX, startZ), startZ),
      verticalVelocity: 0,
      grounded: true,
    };
    let targetIndex = 0;
    for (let frame = 0; frame < 1800 && targetIndex < targets.length; frame += 1) {
      const target = targets[targetIndex];
      const dx = target.x - player.position.x;
      const dz = target.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      const direction = distance > 0.01 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 };
      if (player.grounded) {
        if (Math.abs(player.position.y - target.y) < 0.35 && distance < 1.5) {
          targetIndex += 1;
          continue;
        }
        jumpPlayer(player);
      }
      updatePlayerMotion(player, { dt: 1 / 60, direction, speed: 6.5, colliders, heightAt });
    }
    assert.equal(
      targetIndex,
      targets.length,
      `route stopped at target ${targetIndex + 1} at ${player.position.toArray().join(', ')}`,
    );
    assert.equal(player.grounded, true);
    assert.ok(player.position.y > approach.at(-1).maxY);
  } finally {
    disposeObject(environment);
  }
});

test('the crashed harvester blocks sandworm line of sight through its hull', () => {
  const template = normalizeHarvesterModel(createSourceModel());
  const { group, colliders } = createCrashedHarvester(template, {
    site: { x: 0, z: 0, yaw: 0.4, pitch: -0.1, roll: 0.2, bury: 1.5 },
    heightAt: () => 5,
  });
  try {
    group.updateMatrixWorld(true);
    const target = group.localToWorld(new THREE.Vector3(0, 0, 30));
    const player = group.localToWorld(new THREE.Vector3(0, 0, -30));
    target.y = 5;
    player.y = 5;
    assert.equal(attackHasLineOfSight(player, target, colliders), false);
    assert.equal(attackHasLineOfSight(player, target, []), true);
  } finally {
    disposeObject(group);
    disposeObject(template);
  }
});

test('harvester hull blocks shallow and deep horizontal entries without tunneling', () => {
  const template = normalizeHarvesterModel(createSourceModel());
  const { group, colliders } = createCrashedHarvester(template, {
    site: { x: 0, z: 0, yaw: 0, pitch: 0, roll: 0, bury: 0 },
    heightAt: () => 0,
  });
  try {
    for (const startZ of [20, 10.4]) {
      const player = {
        position: new THREE.Vector3(0, 1, startZ),
        verticalVelocity: 0,
        grounded: true,
      };
      updatePlayerMotion(player, {
        dt: 1,
        direction: { x: 0, z: -1 },
        speed: startZ === 20 ? 10 : 1,
        colliders,
        heightAt: () => 0,
      });
      assert.ok(player.position.z >= colliders[0].maxZ, `player tunneled from ${startZ}`);
    }
  } finally {
    disposeObject(group);
    disposeObject(template);
  }
});

test('optimized harvester asset is local, compact, and retains its license metadata', () => {
  const source = JSON.parse(readFileSync(new URL('../assets/spice-harvester/scene.gltf', import.meta.url), 'utf8'));
  assert.equal(source.buffers[0].uri, 'scene.bin');
  assert.ok(source.images.every((image) => image.uri.startsWith('textures/')));
  assert.equal(source.extensionsRequired, undefined);
  assert.equal(source.asset.extras.license, 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)');
  assert.ok(source.asset.extras.optimizedTriangles < 400000);
  assert.ok(source.asset.extras.sourceTriangles > source.asset.extras.optimizedTriangles);
  assert.equal(source.meshes[0].primitives.length, 7);
  const triangles = source.meshes[0].primitives.reduce(
    (total, primitive) => total + source.accessors[primitive.indices].count / 3,
    0,
  );
  assert.equal(triangles, source.asset.extras.optimizedTriangles);
});
