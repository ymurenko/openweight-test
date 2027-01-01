import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createMountainLayers, createMountainRange, MOUNTAIN_RANGE } from '../src/mountains.js';
import { heightAt, PLAY_AREA } from '../src/terrain.js';

function dispose(mountains) {
  mountains.geometry.dispose();
  mountains.material.dispose();
}

test('northern mountain range is deterministic, finite, and outside the play area', () => {
  const first = createMountainRange();
  const second = createMountainRange();
  try {
    const firstPositions = first.geometry.attributes.position;
    const secondPositions = second.geometry.attributes.position;
    assert.deepEqual(firstPositions.array, secondPositions.array);
    assert.deepEqual(first.geometry.attributes.color.array, second.geometry.attributes.color.array);
    assert.ok(Array.from(firstPositions.array).every(Number.isFinite));
    assert.ok(first.geometry.boundingBox.min.z < -PLAY_AREA);
    assert.ok(first.geometry.boundingBox.max.y > 90
      && first.geometry.boundingBox.max.y < 130,
    `expected roughly half-height peaks, got ${first.geometry.boundingBox.max.y}`);
    assert.equal(first.geometry.boundingBox.max.z, MOUNTAIN_RANGE.frontZ);
    assert.equal(first.geometry.boundingBox.min.z, MOUNTAIN_RANGE.backZ);
  } finally {
    dispose(first);
    dispose(second);
  }
});

test('mountain range tapers at its ends and varies along its length', () => {
  const mountains = createMountainRange();
  try {
    const positions = mountains.geometry.attributes.position;
    const halfWidth = MOUNTAIN_RANGE.width / 2;
    let endMax = -Infinity;
    for (let index = 0; index < positions.count; index += 1) {
      if (Math.abs(Math.abs(positions.getX(index)) - halfWidth) < 0.01) {
        endMax = Math.max(endMax, positions.getY(index));
      }
    }
    assert.ok(endMax <= -9.999, 'the range should fade below the terrain at both ends');

    const peakHeights = [];
    for (const x of [-600, -300, 0, 300, 600]) {
      let peak = -Infinity;
      for (let index = 0; index < positions.count; index += 1) {
        if (Math.abs(positions.getX(index) - x) < 0.01) {
          peak = Math.max(peak, positions.getY(index));
        }
      }
      peakHeights.push(peak);
    }
    assert.ok(Math.max(...peakHeights) - Math.min(...peakHeights) > 20);
  } finally {
    dispose(mountains);
  }
});

test('M4 mountain horizons have three progressively hazier layers', () => {
  const layers = createMountainLayers();
  try {
    assert.equal(layers.children.length, 3);
    const colors = layers.children.map((mountain) => {
      const color = mountain.geometry.attributes.color;
      return [color.getX(0), color.getY(0), color.getZ(0)];
    });
    assert.notDeepEqual(colors[0], colors[1]);
    assert.notDeepEqual(colors[1], colors[2]);
    assert.ok(layers.children[2].geometry.boundingBox.min.z
      < layers.children[0].geometry.boundingBox.min.z);
  } finally {
    for (const mountain of layers.children) dispose(mountain);
  }
});

test('mountain peaks are visible from the spawn looking north', () => {
  const mountains = createMountainRange();
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 2000);
  try {
    // Yaw zero looks along -Z, which is north in this scene.
    camera.position.set(0, heightAt(0, 18) + 1.7, 18);
    camera.rotation.set(0, 0, 0);
    camera.updateMatrixWorld();
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const positions = mountains.geometry.attributes.position;
    let visiblePeaks = 0;
    for (let index = 0; index < positions.count; index += 1) {
      const point = new THREE.Vector3(
        positions.getX(index),
        positions.getY(index),
        positions.getZ(index),
      );
      if (point.y < 50 || point.clone().sub(camera.position).dot(forward) <= 0) continue;
      const projected = point.project(camera);
      if (projected.z >= -1 && projected.z <= 1
        && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1) {
        visiblePeaks += 1;
      }
    }
    assert.ok(visiblePeaks > 100, `expected visible northern peaks, got ${visiblePeaks}`);
  } finally {
    dispose(mountains);
  }
});
