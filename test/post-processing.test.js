import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BloomEffect,
  DepthOfFieldEffect,
  SSAOEffect,
  ToneMappingEffect,
} from 'postprocessing';
import { createCinematicEffects } from '../src/post-processing.js';

test('cinematic pipeline includes advanced effects and final tone mapping', () => {
  const camera = new THREE.PerspectiveCamera();
  const normalTexture = new THREE.Texture();
  const effects = createCinematicEffects(camera, normalTexture);
  assert.ok(effects[0] instanceof BloomEffect);
  assert.ok(effects.some((effect) => effect instanceof SSAOEffect));
  assert.ok(effects.some((effect) => effect instanceof DepthOfFieldEffect));
  assert.ok(effects.at(-1) instanceof ToneMappingEffect);
  assert.equal(effects.filter((effect) => effect instanceof ToneMappingEffect).length, 1);
  for (const effect of effects) effect.dispose();
  normalTexture.dispose();
});
