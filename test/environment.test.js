import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnvironment } from '../src/environment.js';

function makeEnvironment() {
  // Empty procedural texture slots keep this geometry test independent of the DOM.
  return createEnvironment({ rockTextures: {} });
}

function disposeEnvironment(root) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
    else if (object.material) materials.add(object.material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

function instanceCount(group) {
  return group.children.reduce((total, child) => total + (child.isInstancedMesh ? child.count : 0), 0);
}

test('M2 environment has varied deterministic rocks and collision bounds', () => {
  const first = makeEnvironment();
  const second = makeEnvironment();
  try {
    const clusters = first.getObjectByName('clustered-rocks');
    assert.equal(clusters.userData.clusterCount, 12);
    assert.equal(clusters.children.length, 3);
    assert.ok(instanceCount(clusters) >= 100);
    assert.equal(new Set(clusters.children.map((mesh) => mesh.geometry.name)).size, 3);
    for (const mesh of clusters.children) assert.ok(mesh.isInstancedMesh);

    const buried = first.getObjectByName('buried-rocks');
    assert.equal(buried.children.length, 3);
    assert.equal(instanceCount(buried), 44);

    const landmarks = first.getObjectByName('navigational-landmarks');
    assert.ok(landmarks.isInstancedMesh);
    assert.equal(landmarks.count, 3);
    assert.deepEqual(landmarks.userData.landmarkIds, ['west-sentinel', 'east-sentinel', 'north-sentinel']);

    const approach = first.getObjectByName('harvester-approach-rocks');
    assert.ok(approach.isInstancedMesh);
    assert.equal(approach.count, 6);
    assert.equal(approach.userData.stepCount, 6);
    assert.equal(first.getObjectByName('stratified-formations'), undefined);
    assert.equal(first.getObjectByName('dry-branching-vegetation'), undefined);

    const colliders = first.userData.rockColliders;
    const approachColliders = colliders.slice(-approach.count);
    assert.equal(approachColliders.length, 6);
    for (let index = 1; index < approachColliders.length; index += 1) {
      assert.ok(approachColliders[index].maxY >= approachColliders[index - 1].maxY);
    }
    assert.equal(
      colliders.length,
      instanceCount(clusters) + instanceCount(buried) + landmarks.count + approach.count,
    );
    for (const collider of colliders) {
      assert.ok(collider.minX <= collider.maxX);
      assert.ok(collider.minY <= collider.maxY);
      assert.ok(collider.minZ <= collider.maxZ);
      assert.ok(['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ']
        .every((key) => Number.isFinite(collider[key])));
      assert.ok(collider.triangles.length > 0);
      assert.equal(collider.triangles.length % 9, 0);
      assert.ok(collider.triangles.every(Number.isFinite));
    }

    for (const name of [
      'clustered-rocks-type-0', 'clustered-rocks-type-1', 'clustered-rocks-type-2',
      'buried-rocks-type-0', 'buried-rocks-type-1', 'buried-rocks-type-2',
      'navigational-landmarks', 'harvester-approach-rocks',
    ]) {
      const firstMesh = first.getObjectByName(name);
      const secondMesh = second.getObjectByName(name);
      assert.deepEqual(Array.from(firstMesh.instanceMatrix.array), Array.from(secondMesh.instanceMatrix.array));
      assert.ok(Array.from(firstMesh.instanceMatrix.array).every(Number.isFinite));
    }
  } finally {
    disposeEnvironment(first);
    disposeEnvironment(second);
  }
});
