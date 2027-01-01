import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  ATTACK_DURATION,
  ATTACK_RADIUS,
  ERUPTION_PLAYBACK_DURATION,
  ERUPTION_PLAYBACK_RATE,
  FULL_POP_UP_HEIGHT,
  normalizeSandwormModel,
  POP_UP_HEIGHT,
  SANDWORM_WIDTH,
  SANDWORM_ANIMATION_RATE,
  SANDWORM_DISAPPEARANCE_DURATION,
  SANDWORM_ERUPTION_DURATION,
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

test('glTF sandworm and its strike area are 1.5 times the previous popup', () => {
  const template = createTemplate();
  try {
    template.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(template);
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(Math.abs(ATTACK_RADIUS - 24.6) < 1e-10);
    assert.ok(Math.abs(SANDWORM_WIDTH - 49.2) < 1e-10);
    assert.equal(FULL_POP_UP_HEIGHT, 96);
    assert.ok(Math.abs(bounds.max.y - 84) < 1e-5);
    assert.ok(Math.abs(size.x - SANDWORM_WIDTH) < 1e-5);
    assert.ok(Math.abs(size.z - SANDWORM_WIDTH) < 1e-5);
    assert.ok(size.y > 84, 'the long body should extend below the visible pop-up');
    assert.ok(Math.abs((bounds.min.x + bounds.max.x) / 2) < 1e-5);
    assert.ok(Math.abs((bounds.min.z + bounds.max.z) / 2) < 1e-5);
  } finally {
    disposeObject(template);
  }
});

test('sandworm keeps warning, pop-up, dust, and cleanup behavior with glTF clones', () => {
  const scene = new THREE.Scene();
  const template = createTemplate();
  const bursts = [];
  const dust = { burst: (...args) => bursts.push(args) };
  const worm = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0), template, dust);
  try {
    assert.equal(scene.children.length, 2);
    assert.equal(worm.ring.geometry.parameters.outerRadius, ATTACK_RADIUS);
    assert.equal(worm.disk.geometry.parameters.radius, ATTACK_RADIUS);
    assert.ok(worm.model.getObjectByProperty('isMesh', true));
    assert.ok(Math.abs(POP_UP_HEIGHT / FULL_POP_UP_HEIGHT - 0.31) < 1e-6);
    assert.equal(SANDWORM_ANIMATION_RATE, 0.5);
    assert.equal(WARNING_DURATION, 6.4);
    assert.equal(SANDWORM_DISAPPEARANCE_DURATION, 11.2);
    assert.equal(SANDWORM_ERUPTION_DURATION, 12);
    assert.equal(ERUPTION_PLAYBACK_DURATION, 14.2);
    assert.equal(ERUPTION_PLAYBACK_RATE, 12 / 14.2);
    assert.equal(ATTACK_DURATION, 14.2);
    assert.equal(ATTACK_DURATION - SANDWORM_DISAPPEARANCE_DURATION, 3);

    worm.update(0);
    assert.equal(worm.warning.visible, true);
    assert.equal(worm.group.visible, false);
    assert.equal(bursts.length, 0);

    worm.update(WARNING_DURATION + 0.5);
    assert.equal(worm.group.visible, true);
    assert.equal(bursts.length, 1, 'the eruption emits one shared dust-cloud burst');
    assert.equal(bursts[0][0], worm.target);
    assert.equal(bursts[0][1].count, 72);
    const firstHeight = worm.group.position.y;
    const modelRotation = worm.model.rotation.clone();

    worm.update(WARNING_DURATION + 0.8);
    assert.notEqual(worm.group.position.y, firstHeight);
    assert.deepEqual(worm.model.rotation.toArray(), modelRotation.toArray(), 'the glTF mouth/model pose stays static');
    assert.equal(bursts.length, 1, 'subsequent frames do not duplicate the eruption cloud');
    assert.ok(bursts[0][0].toArray().every(Number.isFinite));

    worm.update(SANDWORM_DISAPPEARANCE_DURATION - 0.01);
    assert.equal(worm.group.visible, true);
    worm.update(SANDWORM_DISAPPEARANCE_DURATION);
    assert.equal(worm.group.visible, false, 'the popup is gone three seconds before audio ends');

    worm.update(ATTACK_DURATION);
    assert.equal(worm.group.visible, false);
    assert.equal(bursts.length, 1, 'cleanup does not emit another cloud');
  } finally {
    worm.dispose();
    disposeObject(template);
  }
  assert.equal(scene.children.length, 0);
});

test('each attack owns its mesh resources and can reuse the loaded template', () => {
  const scene = new THREE.Scene();
  const template = createTemplate();
  const first = new SandwormVisual(scene, new THREE.Vector3(0, 0, 0), template);
  const second = new SandwormVisual(scene, new THREE.Vector3(20, 0, 0), template);
  try {
    const firstMesh = first.model.getObjectByProperty('isMesh', true);
    const secondMesh = second.model.getObjectByProperty('isMesh', true);
    assert.notEqual(firstMesh, secondMesh);
    assert.notEqual(firstMesh.geometry, secondMesh.geometry);
    assert.notEqual(firstMesh.material, secondMesh.material);
    first.dispose();
    second.update(WARNING_DURATION + 0.8);
    assert.equal(second.group.visible, true);
  } finally {
    first.dispose();
    second.dispose();
    disposeObject(template);
  }
});

test('reviewed glTF asset has local resources and no animation clips', () => {
  const source = JSON.parse(readFileSync(new URL('../assets/sandworm/scene.gltf', import.meta.url), 'utf8'));
  assert.equal(source.buffers[0].uri, 'scene.bin');
  assert.ok(source.images.every((image) => image.uri.startsWith('textures/')));
  assert.equal(source.animations, undefined);
  assert.equal(source.extensionsRequired, undefined);
});
