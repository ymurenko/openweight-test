import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDustCloudTexture, DustSystem } from '../src/dust.js';
import { SAND_BASE_COLOR } from '../src/terrain.js';

test('procedural dust sprites have soft irregular alpha instead of hard dots', () => {
  const texture = createDustCloudTexture(64);
  try {
    assert.equal(texture.image.width, 64);
    assert.equal(texture.image.height, 64);
    const alpha = texture.image.data;
    let minimum = 255;
    let maximum = 0;
    let nonzero = 0;
    for (let index = 3; index < alpha.length; index += 4) {
      minimum = Math.min(minimum, alpha[index]);
      maximum = Math.max(maximum, alpha[index]);
      if (alpha[index] > 0) nonzero += 1;
    }
    assert.equal(minimum, 0, 'the sprite fades to transparent at its edges');
    assert.ok(maximum > 180, 'the cloud has a dense core');
    assert.ok(nonzero > 500 && nonzero < alpha.length / 4, 'the cloud is not a full square');
    assert.ok(texture.isDataTexture);
  } finally {
    texture.dispose();
  }
});

test('dust bursts expand, fade, respect terrain, and return to an empty pool', () => {
  const scene = new THREE.Scene();
  const dust = new DustSystem(scene, { capacity: 8, heightAt: () => 0 });
  try {
    dust.setViewportHeight(800);
    assert.equal(dust.material.uniforms.uScale.value, 400);
    assert.equal(dust.material.uniforms.uColor.value.getHex(), SAND_BASE_COLOR,
      'dust uses the terrain base sand color rather than white');
    dust.burst(new THREE.Vector3(0, 1, 0), {
      count: 4, radius: 2, speed: 5, upward: 3, size: 2, growth: 8, lifetime: 1,
    });
    assert.equal(dust.activeCount, 4);
    assert.equal(dust.points.visible, true);
    const initialSize = dust.sizes[0];
    dust.update(0.1);
    assert.ok(dust.sizes[0] > initialSize, 'cloud puffs grow as they billow');
    assert.ok(Array.from(dust.positions).every(Number.isFinite));
    assert.ok(Array.from(dust.opacities).every((value) => value >= 0 && value <= 1));
    assert.ok(dust.positions[1] >= 0.12, 'particles cannot sink through the ground');
    dust.update(2);
    assert.equal(dust.activeCount, 0);
    assert.equal(dust.points.visible, false);
  } finally {
    dust.dispose();
  }
  assert.equal(scene.children.length, 0);
});

test('dust can be born in a ring at the footprint edge', () => {
  const scene = new THREE.Scene();
  const dust = new DustSystem(scene, { capacity: 32, heightAt: () => 0 });
  try {
    dust.emit(new THREE.Vector3(), {
      count: 32, innerRadius: 10, radius: 12, speed: 0, upward: 0, lifetime: 10,
    });
    for (let index = 0; index < dust.activeCount; index += 1) {
      const radius = Math.hypot(dust.positions[index * 3], dust.positions[index * 3 + 2]);
      assert.ok(radius >= 10 && radius <= 12);
    }
  } finally {
    dust.dispose();
  }
});

test('dust cloud sizes vary by plus or minus 30 percent', () => {
  const scene = new THREE.Scene();
  const dust = new DustSystem(scene, { capacity: 64, heightAt: () => 0 });
  try {
    dust.emit(new THREE.Vector3(), { count: 64, size: 10, lifetime: 10 });
    const sizes = dust.particles.filter((particle) => particle.active).map((particle) => particle.size);
    assert.equal(sizes.length, 64);
    assert.ok(sizes.every((size) => size >= 7 && size <= 13));
    assert.ok(sizes.some((size) => size < 9), 'some clouds are smaller than their base size');
    assert.ok(sizes.some((size) => size > 11), 'some clouds are larger than their base size');
    assert.ok(new Set(sizes).size > 1, 'clouds do not all share one size');
  } finally {
    dust.dispose();
  }
});

test('the default dust pool retains dense overlapping cloud layers', () => {
  const scene = new THREE.Scene();
  const dust = new DustSystem(scene, { heightAt: () => 0 });
  try {
    dust.emit(new THREE.Vector3(), { count: 900, lifetime: 10 });
    assert.equal(dust.activeCount, 900, 'dense sandworm layers are not immediately recycled');
    assert.equal(dust.particles.filter((particle) => particle.active).length, 900);
  } finally {
    dust.dispose();
  }
});

test('the shared dust pool stays bounded when emitters overlap', () => {
  const scene = new THREE.Scene();
  const dust = new DustSystem(scene, { capacity: 4, heightAt: () => 0 });
  try {
    dust.emit(new THREE.Vector3(), { count: 10, lifetime: 10 });
    assert.equal(dust.activeCount, 4);
    assert.equal(dust.particles.filter((particle) => particle.active).length, 4);
    dust.clear();
    assert.equal(dust.activeCount, 0);
    assert.equal(dust.points.visible, false);
  } finally {
    dust.dispose();
  }
});
