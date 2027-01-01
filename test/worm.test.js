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
  SANDWORM_MOUTH_EMERGENCE_AGE,
  SandwormVisual,
  WARNING_DURATION,
  sandwormShakeIntensity,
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

test('glTF sandworm and its footprint are 1.5 times the previous popup', () => {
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
    assert.equal(scene.children.length, 1, 'only the worm group is added; no warning circle exists');
    assert.equal(worm.warning, undefined);
    assert.ok(worm.model.getObjectByProperty('isMesh', true));
    assert.ok(Math.abs(POP_UP_HEIGHT / FULL_POP_UP_HEIGHT - 0.31) < 1e-6);
    assert.equal(SANDWORM_ANIMATION_RATE, 0.5);
    assert.equal(WARNING_DURATION, 6.4);
    assert.equal(SANDWORM_DISAPPEARANCE_DURATION, 13);
    assert.equal(SANDWORM_ERUPTION_DURATION, 12);
    assert.equal(ERUPTION_PLAYBACK_DURATION, 14.2);
    assert.equal(ERUPTION_PLAYBACK_RATE, 12 / 14.2);
    assert.equal(ATTACK_DURATION, 14.2);
    assert.ok(Math.abs(ATTACK_DURATION - SANDWORM_DISAPPEARANCE_DURATION - 1.2) < 1e-10);

    worm.update(0);
    assert.equal(worm.group.visible, false, 'the warning text remains in the HUD without a ground marker');
    assert.equal(bursts.length, 0);

    assert.equal(worm.update(SANDWORM_MOUTH_EMERGENCE_AGE - 0.01), null);
    assert.equal(bursts.length, 0, 'nothing emerges before the mouth boundary');
    assert.equal(worm.update(SANDWORM_MOUTH_EMERGENCE_AGE), 'eruption',
      'the mouth, dust, and burst-sound event share one boundary');
    assert.equal(worm.group.visible, true);
    assert.equal(bursts.length, 2, 'the eruption emits ring and central dust layers');
    assert.equal(bursts[0][0], worm.target);
    assert.equal(bursts[0][1].count, 192);
    assert.ok(bursts[0][1].innerRadius > ATTACK_RADIUS * 0.8,
      'the dense wall starts at the footprint edge');
    assert.equal(bursts[1][1].count, 96);
    assert.ok(bursts[1][1].radius >= ATTACK_RADIUS * 0.9,
      'central clouds cover the complete body footprint');
    assert.ok(bursts[1][1].size >= bursts[0][1].size,
      'central clouds conceal the ground clipped by the worm');
    const firstHeight = worm.group.position.y;
    const modelRotation = worm.model.rotation.clone();

    assert.equal(worm.update(WARNING_DURATION + 0.8), null);
    assert.notEqual(worm.group.position.y, firstHeight);
    assert.deepEqual(worm.model.rotation.toArray(), modelRotation.toArray(), 'the glTF mouth/model pose stays static');
    assert.equal(bursts.length, 2, 'subsequent frames do not duplicate the eruption cloud');
    assert.ok(bursts[0][0].toArray().every(Number.isFinite));

    worm.update(SANDWORM_DISAPPEARANCE_DURATION - 0.01);
    assert.equal(worm.group.visible, true);
    worm.update(SANDWORM_DISAPPEARANCE_DURATION);
    assert.equal(worm.group.visible, false, 'the slowed popup is gone before audio ends');

    worm.update(ATTACK_DURATION);
    assert.equal(worm.group.visible, false);
    assert.equal(bursts.length, 2, 'cleanup does not emit another cloud');
  } finally {
    worm.dispose();
    disposeObject(template);
  }
  assert.equal(scene.children.length, 0);
});

test('sandworm uses ease-in-circ as it returns into the ground', () => {
  const scene = new THREE.Scene();
  const template = createTemplate();
  const worm = new SandwormVisual(scene, new THREE.Vector3(), template);
  try {
    for (const progress of [0.25, 0.5, 0.75]) {
      const strikeAge = 1.5 + progress * 1.8;
      worm.update(WARNING_DURATION + strikeAge / SANDWORM_ANIMATION_RATE);
      const expectedRise = Math.sqrt(1 - progress ** 2);
      const expectedY = worm.target.y - FULL_POP_UP_HEIGHT + expectedRise * POP_UP_HEIGHT;
      assert.ok(Math.abs(worm.group.position.y - expectedY) < 1e-8,
        'the return uses ease-in-circ rather than a linear drop');
    }
  } finally {
    worm.dispose();
    disposeObject(template);
  }
});

test('sandworm emits footprint dust during its slowed return and stops underground', () => {
  const scene = new THREE.Scene();
  const template = createTemplate();
  const emissions = [];
  const dust = {
    burst() {},
    emit: (position, options) => emissions.push({ position, options }),
  };
  const worm = new SandwormVisual(scene, new THREE.Vector3(), template, dust);
  try {
    worm.update(SANDWORM_MOUTH_EMERGENCE_AGE);
    worm.update(WARNING_DURATION + 1.5 / SANDWORM_ANIMATION_RATE);
    const beforeReturn = emissions.length;
    assert.ok(beforeReturn > 0, 'the body emits dust while it intersects the ground');

    worm.update(WARNING_DURATION + (1.5 + 0.25 * 1.8) / SANDWORM_ANIMATION_RATE);
    assert.ok(emissions.length > beforeReturn, 'the return emits more footprint dust');
    const ring = emissions.find(({ options }) => options.innerRadius > ATTACK_RADIUS * 0.7);
    assert.ok(ring, 'the outer clipping boundary receives a ring of dust');
    assert.equal(ring.options.count, 12);
    assert.ok(ring.options.size >= 22 && ring.options.opacity >= 0.8,
      'ring clouds are large and opaque enough to cover clipping edges');
    const interior = emissions.find(({ options }) => options.innerRadius === undefined
      && options.radius >= ATTACK_RADIUS * 0.7);
    assert.ok(interior, 'interior clouds cover the rest of the footprint');
    assert.equal(interior.options.count, 10);
    assert.ok(interior.options.size >= 26 && interior.options.opacity >= 0.85,
      'interior clouds conceal the remaining ground contacts');

    const beforeDisappearance = emissions.length;
    worm.update(SANDWORM_DISAPPEARANCE_DURATION);
    assert.equal(worm.group.visible, false);
    assert.equal(emissions.length, beforeDisappearance, 'no dust is emitted after disappearance');
  } finally {
    worm.dispose();
    disposeObject(template);
  }
});

test('sandworm shake is four times as intense, peaks at emergence, and ends with the worm', () => {
  assert.equal(sandwormShakeIntensity(0, 0), 0);
  const early = sandwormShakeIntensity(1, 0);
  assert.ok(early > 0 && early < 0.8, 'the warning rumble starts gently');
  const peak = sandwormShakeIntensity(SANDWORM_MOUTH_EMERGENCE_AGE, 0);
  assert.equal(peak, 4, 'the mouth-emergence audio event has four times the original peak shake');
  assert.equal(sandwormShakeIntensity(SANDWORM_MOUTH_EMERGENCE_AGE, 40), 2,
    'distance attenuation retains the previous falloff');
  assert.ok(sandwormShakeIntensity(SANDWORM_MOUTH_EMERGENCE_AGE + 0.1, 0) < peak);
  const settled = sandwormShakeIntensity(SANDWORM_MOUTH_EMERGENCE_AGE + 2, 0);
  assert.ok(settled > 0 && settled < 0.8, 'the impact settles into a gentle shake');
  assert.equal(sandwormShakeIntensity(SANDWORM_DISAPPEARANCE_DURATION, 0), 0);
  assert.equal(sandwormShakeIntensity(SANDWORM_DISAPPEARANCE_DURATION + 1, 0), 0);
  assert.ok(sandwormShakeIntensity(8, 80) < sandwormShakeIntensity(8, 0),
    'distance attenuates the shake');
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
