import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CollisionDebugView,
  colliderLinePositions,
  downloadCanvasScreenshot,
  formatCoordinates,
  formatViewAngles,
  screenshotFilename,
  updateFreeFlight,
} from '../src/debug.js';

test('free flight follows the view and vertical controls without world bounds', () => {
  const position = new THREE.Vector3(0, 0, 0);
  updateFreeFlight(position, new Set(['KeyW']), 0, 0, 1, 10);
  assert.deepEqual(position.toArray(), [0, 0, -10]);
  updateFreeFlight(position, new Set(['Space']), 0, 0, 1, 10);
  assert.equal(position.y, 10);
  updateFreeFlight(position, new Set(['ShiftLeft']), 0, 0, 1, 10);
  assert.equal(position.y, 0);
  updateFreeFlight(position, new Set(['KeyW']), 0, Math.PI / 2, 1, 10);
  assert.ok(Math.abs(position.y - 10) < 1e-10);
  updateFreeFlight(position, new Set(['KeyW']), 0, 0, 100, 10);
  assert.equal(position.z, -1010, 'free flight is not clamped to the play area');
});

test('free flight normalizes diagonal input and ignores zero dt', () => {
  const position = new THREE.Vector3();
  updateFreeFlight(position, new Set(['KeyW', 'KeyD', 'Space']), 0, 0, 1, 12);
  assert.ok(Math.abs(position.length() - 12) < 1e-10);
  const before = position.clone();
  updateFreeFlight(position, new Set(['KeyW']), 0, 0, 0, 12);
  assert.deepEqual(position.toArray(), before.toArray());
});

test('coordinate and angle readouts use world units and degrees', () => {
  assert.equal(formatCoordinates({ x: 1.234, y: -2, z: 3 }), 'X 1.23  Y -2.00  Z 3.00');
  assert.equal(formatViewAngles(Math.PI, -Math.PI / 2), 'YAW 180.0°  PITCH -90.0°');
});

test('screenshot downloads a PNG through a temporary anchor', async () => {
  const clicks = [];
  const revoked = [];
  const anchor = {
    style: {},
    click() { clicks.push({ href: this.href, download: this.download }); },
    remove() { this.removed = true; },
  };
  const documentRef = {
    createElement: (name) => {
      assert.equal(name, 'a');
      return anchor;
    },
    body: { appendChild: (element) => assert.equal(element, anchor) },
  };
  const urlApi = {
    createObjectURL: (blob) => {
      assert.equal(blob.type, 'image/png');
      return 'blob:test';
    },
    revokeObjectURL: (url) => revoked.push(url),
  };
  const canvas = {
    toBlob(callback, type) {
      assert.equal(type, 'image/png');
      callback({ type });
    },
  };
  const date = new Date('2026-12-31T12:34:56.789Z');
  const position = new THREE.Vector3(-25.16, 104.8, 234.67);
  const yaw = 726.1 * Math.PI / 180;
  const pitch = -10.4 * Math.PI / 180;
  const expected = '2026-12-31T12-34-56-789Z_X-25.16_Y104.80_Z234.67_YAW726.1_PITCH-10.4.png';
  const filename = await downloadCanvasScreenshot(canvas, {
    documentRef, urlApi, date, position, yaw, pitch,
  });
  assert.equal(filename, expected);
  assert.deepEqual(clicks, [{ href: 'blob:test', download: expected }]);
  assert.equal(anchor.removed, true);
  assert.deepEqual(revoked, ['blob:test']);
  assert.equal(screenshotFilename(date, position, yaw, pitch), expected);
  assert.equal(filename.includes('arrakis'), false);
});

test('collision lines use triangle edges and box fallback edges', () => {
  const triangle = colliderLinePositions({ triangles: [0, 0, 0, 1, 0, 0, 0, 1, 0] });
  assert.equal(triangle.length, 18);
  assert.deepEqual(Array.from(triangle.slice(0, 6)), [0, 0, 0, 1, 0, 0]);
  const box = colliderLinePositions({ minX: 0, maxX: 1, minY: 0, maxY: 2, minZ: 0, maxZ: 3 });
  assert.equal(box.length, 72);
});

test('collision debug view toggles and refreshes moving colliders', () => {
  const scene = new THREE.Scene();
  const view = new CollisionDebugView(scene);
  view.setStaticColliders([{ minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }]);
  view.updateDynamicColliders([{ triangles: [0, 0, 0, 1, 0, 0, 0, 1, 0] }]);
  assert.equal(view.staticGroup.children.length, 1);
  assert.equal(view.dynamicGroup.children.length, 1);
  view.setVisible(true);
  assert.equal(view.group.visible, true);
  view.updateDynamicColliders([]);
  assert.equal(view.dynamicGroup.children.length, 0);
  view.dispose();
  assert.equal(scene.children.includes(view.group), false);
});
