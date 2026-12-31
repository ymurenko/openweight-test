import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  ATTACK_DURATION,
  ATTACK_RADIUS,
  DUST_DURATION,
  normalizeSandwormModel,
  SANDWORM_WIDTH,
  SandwormVisual,
  WARNING_DURATION,
} from '../src/worm.js';

function createSourceModel() {
  const source = new THREE.Group();
  const geometry = new THREE.CylinderGeometry(6, 6, 109, 16, 1);
  geometry.rotateX(Math.PI / 2);
  source.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()));
  return source;
}

function createTemplate() {
  return normalizeSandwormModel(createSourceModel());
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

test('sandworm asset is widened beyond the harvester without changing the hit ring', () => {
  const template = createTemplate();
  try {
    template.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(template);
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(Math.abs(bounds.max.y - 28) < 1e-5);
    assert.ok(Math.abs(size.x - SANDWORM_WIDTH) < 1e-5);
    assert.ok(Math.abs(size.z - SANDWORM_WIDTH) < 1e-5);
    assert.ok(SANDWORM_WIDTH > 42, 'the worm is wider than the 42-unit harvester');
    assert.ok(size.y > 28, 'the long body extends below the visible pop-up volume');
    assert.ok(Math.abs((bounds.min.x + bounds.max.x) / 2) < 1e-5);
    assert.ok(Math.abs((bounds.min.z + bounds.max.z) / 2) < 1e-5);
  } finally {
    disposeObject(template);
  }
});

test('warning gives way to an expanding, fading dust cloud and cleanup', () => {
  const scene = new THREE.Scene();
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  try {
    assert.equal(scene.children.length, 2, 'no pop-up model or light is added');
    assert.equal(worm.ring.geometry.parameters.outerRadius, ATTACK_RADIUS);
    assert.equal(worm.dustGroup.visible, false);

    worm.update(0);
    assert.equal(worm.warning.visible, true);
    assert.equal(worm.dustGroup.visible, false);

    worm.update(WARNING_DURATION + 0.5);
    assert.equal(worm.dustGroup.visible, true);
    assert.equal(worm.dust.visible, true);
    assert.equal(worm.dustCloud.visible, true);
    assert.ok(worm.dust.material.opacity > 0);
    assert.ok(worm.dustCloud.material.opacity > 0);
    const firstPositions = Float32Array.from(worm.dustGeometry.attributes.position.array);
    const firstScale = worm.dustCloud.scale.clone();

    worm.update(WARNING_DURATION + 0.8);
    assert.notDeepEqual(Array.from(worm.dustGeometry.attributes.position.array), Array.from(firstPositions));
    assert.ok(worm.dustCloud.scale.x > firstScale.x, 'the cloud expands as it rises');
    assert.ok(Array.from(worm.dustGeometry.attributes.position.array).every(Number.isFinite));

    worm.update(WARNING_DURATION + DUST_DURATION);
    assert.equal(worm.dustGroup.visible, false);
    assert.equal(worm.dust.visible, false);
    assert.equal(worm.dustCloud.visible, false);
    assert.equal(worm.dust.material.opacity, 0);
    assert.equal(worm.dustCloud.material.opacity, 0);
    worm.update(ATTACK_DURATION);
  } finally {
    worm.dispose();
  }
  assert.equal(scene.children.length, 0);
});

test('each attack owns its dust resources and can be disposed independently', () => {
  const scene = new THREE.Scene();
  const first = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0));
  const second = new SandwormVisual(scene, new THREE.Vector3(20, 0, 0));
  try {
    assert.notEqual(first.dustGeometry, second.dustGeometry);
    assert.notEqual(first.dust.material, second.dust.material);
    assert.notEqual(first.dustTexture, second.dustTexture);
    first.dispose();
    second.update(WARNING_DURATION + 0.8);
    assert.equal(second.dustGroup.visible, true);
    assert.equal(scene.children.length, 2);
  } finally {
    first.dispose();
    second.dispose();
  }
  assert.equal(scene.children.length, 0);
});

test('reviewed glTF asset has local resources and no animation clips', () => {
  const source = JSON.parse(readFileSync(new URL('../assets/sandworm/scene.gltf', import.meta.url), 'utf8'));
  assert.equal(source.buffers[0].uri, 'scene.bin');
  assert.ok(source.images.every((image) => image.uri.startsWith('textures/')));
  assert.equal(source.animations, undefined);
  assert.equal(source.extensionsRequired, undefined);
});
