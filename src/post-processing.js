import * as THREE from 'three';
import {
  BloomEffect,
  BrightnessContrastEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  NoiseEffect,
  NormalPass,
  RenderPass,
  SSAOEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';

export function createCinematicEffects(camera, normalTexture) {
  return [
    new BloomEffect({
      intensity: 0.34,
      luminanceThreshold: 0.86,
      luminanceSmoothing: 0.2,
      mipmapBlur: true,
    }),
    new SSAOEffect(camera, normalTexture, {
      samples: 8,
      rings: 5,
      intensity: 0.65,
      radius: 0.18,
      bias: 0.025,
      fade: 0.015,
      resolutionScale: 0.5,
    }),
    new DepthOfFieldEffect(camera, {
      focusDistance: 10,
      focusRange: 32,
      bokehScale: 1.8,
      resolutionScale: 0.5,
    }),
    new HueSaturationEffect({ saturation: 0.08 }),
    new BrightnessContrastEffect({ contrast: 0.04 }),
    new NoiseEffect({ premultiply: true }),
    new VignetteEffect({ offset: 0.35, darkness: 0.42 }),
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
  ];
}

export function createPostProcessing(renderer, scene, camera) {
  // Tone mapping is performed by the final effect, not a second time by Three.js.
  renderer.toneMapping = THREE.NoToneMapping;
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: 4,
  });
  composer.addPass(new RenderPass(scene, camera));

  const normalPass = new NormalPass(scene, camera, { resolutionScale: 0.5 });
  composer.addPass(normalPass);
  composer.addPass(new EffectPass(
    camera,
    ...createCinematicEffects(camera, normalPass.texture),
  ));

  const size = renderer.getSize(new THREE.Vector2());
  composer.setSize(size.x, size.y);
  return composer;
}
