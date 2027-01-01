import test from 'node:test';
import assert from 'node:assert/strict';
import { createSandTexture } from '../src/textures.js';

function withMockCanvas(callback) {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement(name) {
      assert.equal(name, 'canvas');
      const canvas = { width: 0, height: 0 };
      const context = {
        createImageData(width, height) {
          return { data: new Uint8ClampedArray(width * height * 4), width, height };
        },
        putImageData(image) {
          canvas.imageData = image;
        },
      };
      canvas.getContext = () => context;
      return canvas;
    },
  };
  try {
    return callback();
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

test('sand has varied grain and soft, broken ripple normals', () => {
  const textures = withMockCanvas(() => createSandTexture());
  try {
    const { map, normalMap } = textures;
    assert.equal(map.image.width, 512);
    assert.equal(normalMap.image.width, 512);
    assert.notEqual(map.repeat.x, normalMap.repeat.x,
      'color and fine detail should not repeat at the same scale');

    const color = map.image.imageData.data;
    const colors = new Set();
    for (let index = 0; index < color.length; index += 4) {
      colors.add(`${color[index]},${color[index + 1]},${color[index + 2]}`);
    }
    assert.ok(colors.size > 50, 'expected visible multi-scale color variation');

    const normal = normalMap.image.imageData.data;
    let deviation = 0;
    let maximum = 0;
    for (let index = 0; index < normal.length; index += 4) {
      const value = Math.max(Math.abs(normal[index] - 128), Math.abs(normal[index + 1] - 128));
      deviation += value;
      maximum = Math.max(maximum, value);
    }
    const samples = normal.length / 4;
    assert.ok(deviation / samples < 35, 'ripple normals should be subtle, not hatched');
    assert.ok(maximum < 60, 'isolated ripple normals should not be too strong');
  } finally {
    textures.map.dispose();
    textures.normalMap.dispose();
  }
});
