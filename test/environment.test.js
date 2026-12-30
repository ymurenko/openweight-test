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

test('M2 environment is deterministic, instanced, and composed', () => {
  const first = makeEnvironment();
  const second = makeEnvironment();
  try {
    const rocks = first.getObjectByName('clustered-rocks');
    assert.ok(rocks.isInstancedMesh);
    assert.equal(rocks.userData.clusterCount, 12);
    assert.ok(rocks.count >= 100);

    const buried = first.getObjectByName('buried-rocks');
    assert.ok(buried.isInstancedMesh);
    assert.equal(buried.count, 44);

    const formations = first.getObjectByName('stratified-formations');
    const layers = formations.children.filter((child) => child.name.startsWith('strata-layer-'));
    assert.equal(layers.length, 6);
    for (const layer of layers) {
      assert.ok(layer.isInstancedMesh);
      assert.equal(layer.count, 7);
    }

    const landmarks = first.getObjectByName('navigational-landmarks');
    assert.ok(landmarks.isInstancedMesh);
    assert.equal(landmarks.count, 3);
    assert.deepEqual(landmarks.userData.landmarkIds, ['west-sentinel', 'east-sentinel', 'north-sentinel']);

    const vegetation = first.getObjectByName('dry-branching-vegetation');
    assert.ok(vegetation.isInstancedMesh);
    assert.ok(vegetation.count > 400);

    for (const name of ['clustered-rocks', 'buried-rocks', 'dry-branching-vegetation', 'navigational-landmarks']) {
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
