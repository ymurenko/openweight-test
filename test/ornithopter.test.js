import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  flightControlsFromKeys,
  normalizeOrnithopterModel,
  OrnithopterVehicle,
  ORNITHOPTER_LENGTH,
} from '../src/ornithopter.js';

function createSourceModel() {
  const source = new THREE.Group();
  source.add(new THREE.Mesh(
    new THREE.BoxGeometry(4, 2, 2),
    new THREE.MeshStandardMaterial(),
  ));
  const rotor = new THREE.Object3D();
  rotor.name = 'Rotor';
  source.add(rotor);
  const times = [0, 7, 29, 33.79166793823242];
  const values = [];
  for (const angle of [0, 0, Math.PI, Math.PI * 2]) {
    const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    values.push(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  }
  const clip = new THREE.AnimationClip('source-flight', times.at(-1), [
    new THREE.QuaternionKeyframeTrack('Rotor.quaternion', times, values),
  ]);
  return { source, clip };
}

function createAsset() {
  const { source, clip } = createSourceModel();
  return normalizeOrnithopterModel(source, [clip]);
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

test('ornithopter normalization grounds and centers the supplied fuselage', () => {
  const asset = createAsset();
  try {
    asset.model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(asset.model);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(size.x - ORNITHOPTER_LENGTH) < 1e-5);
    assert.ok(Math.abs(center.x) < 1e-5);
    assert.ok(Math.abs(center.z) < 1e-5);
    assert.ok(Math.abs(bounds.min.y) < 1e-5);
    assert.ok(Math.abs(asset.animations.takeoff.duration - 7) < 0.05);
    assert.ok(Math.abs(asset.animations.flight.duration - 22) < 0.05);
    assert.ok(asset.animations.landing.duration > 4.7);
    assert.equal(asset.animations.flight.tracks.length, 1);
  } finally {
    disposeObject(asset.model);
  }
});

test('ornithopter takes off, flies with fly-by-wire controls, and lands automatically', () => {
  const asset = createAsset();
  const vehicle = new OrnithopterVehicle(asset, {
    site: { x: 0, z: 0, yaw: 0 },
    heightAt: () => 0,
    playArea: 100,
  });
  try {
    assert.equal(vehicle.mode, 'parked');
    assert.equal(vehicle.enter(), true);
    assert.equal(vehicle.enter(), false);
    for (let frame = 0; frame < 421; frame += 1) vehicle.update(1 / 60, {});
    assert.equal(vehicle.mode, 'flying');
    assert.ok(vehicle.position.y > 7.9);

    const startX = vehicle.position.x;
    for (let frame = 0; frame < 60; frame += 1) {
      vehicle.update(1 / 60, { forward: true, up: true });
    }
    assert.ok(vehicle.position.x > startX + 1);
    assert.ok(vehicle.velocity.y > 0);

    // A low altitude after takeoff starts the landing segment without E.
    vehicle.position.y = 1;
    vehicle.flightTime = 2;
    assert.equal(vehicle.update(1 / 60, { down: true }), 'landing');
    assert.equal(vehicle.mode, 'landing');
    let landed = false;
    for (let frame = 0; frame < 400; frame += 1) {
      if (vehicle.update(1 / 60, {}) === 'landed') {
        landed = true;
        break;
      }
    }
    assert.equal(landed, true);
    assert.equal(vehicle.mode, 'parked');
    assert.equal(vehicle.position.y, 0);
    assert.ok(Object.values(vehicle.collider).every(Number.isFinite));
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('ornithopter can request landing and maps keyboard flight controls', () => {
  const asset = createAsset();
  const vehicle = new OrnithopterVehicle(asset, {
    site: { x: 0, z: 0, yaw: 0 },
    heightAt: () => 0,
  });
  try {
    vehicle.enter();
    for (let frame = 0; frame < 421; frame += 1) vehicle.update(1 / 60, {});
    assert.equal(vehicle.requestLanding(), true);
    assert.equal(vehicle.requestLanding(), false);
    const keys = new Set(['KeyW', 'KeyA', 'Space', 'ShiftRight']);
    assert.deepEqual(flightControlsFromKeys(keys), {
      forward: true,
      back: false,
      left: true,
      right: false,
      up: true,
      down: true,
    });
  } finally {
    disposeObject(asset.model);
    disposeObject(vehicle.model);
  }
});

test('optimized ornithopter asset is local and retains its skinned animation and license', async () => {
  const assetUrl = new URL('../assets/ornithopter/scene.gltf', import.meta.url);
  const source = JSON.parse(readFileSync(assetUrl, 'utf8'));
  assert.equal(source.buffers[0].uri, 'scene.bin');
  assert.equal(source.animations.length, 1);
  assert.equal(source.animations[0].channels.length, 59);
  assert.equal(source.skins[0].joints.length, 46);
  assert.equal(source.extensionsRequired, undefined);
  assert.equal(source.asset.extras.license, 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)');
  assert.equal(source.asset.extras.optimizedTriangles, 177791);
  assert.equal(source.images.length, 5);
  assert.ok(source.images.every((image) => image.uri.startsWith('textures/') && image.uri.endsWith('_baseColor.png')));
  assert.ok(source.images.every((image) => existsSync(new URL(`../assets/ornithopter/${image.uri}`, import.meta.url))));
  assert.ok(source.materials.every((material) => !material.normalTexture
    && !material.pbrMetallicRoughness.metallicRoughnessTexture));

  // Parse the actual geometry and animation in Node without asking for images.
  source.buffers[0].uri = `data:application/octet-stream;base64,${readFileSync(new URL('../assets/ornithopter/scene.bin', import.meta.url)).toString('base64')}`;
  delete source.images;
  delete source.textures;
  delete source.samplers;
  for (const material of source.materials) {
    for (const key of Object.keys(material)) {
      if (key.toLowerCase().includes('texture')) delete material[key];
    }
    for (const key of Object.keys(material.pbrMetallicRoughness)) {
      if (key.toLowerCase().includes('texture')) delete material.pbrMetallicRoughness[key];
    }
  }
  const previousProgressEvent = globalThis.ProgressEvent;
  globalThis.ProgressEvent ??= class ProgressEvent {
    constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
  };
  let asset;
  try {
    const gltf = await new GLTFLoader().parseAsync(JSON.stringify(source), '');
    asset = normalizeOrnithopterModel(gltf.scene, gltf.animations);
    assert.equal(asset.sourceDuration, 33.79166793823242);
    assert.equal(asset.animations.flight.tracks.length, 59);
    const vehicle = new OrnithopterVehicle(asset, { heightAt: () => 0 });
    assert.equal(vehicle.mode, 'parked');
    assert.equal(vehicle.enter(), true);
    for (let frame = 0; frame < 421; frame += 1) vehicle.update(1 / 60, {});
    assert.equal(vehicle.mode, 'flying');
    disposeObject(vehicle.model);
  } finally {
    if (previousProgressEvent === undefined) delete globalThis.ProgressEvent;
    else globalThis.ProgressEvent = previousProgressEvent;
    if (asset) disposeObject(asset.model);
  }
});
