import * as THREE from 'three';
import { heightAt, SAND_BASE_COLOR, seededRandom } from './terrain.js';

const TAU = Math.PI * 2;
const DEFAULT_CAPACITY = 1024;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function smoothStep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hash2(x, y, seed) {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function valueNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(a, b, ux),
    THREE.MathUtils.lerp(c, d, ux),
    uy,
  );
}

// A data texture keeps the effect self-contained and also makes it testable
// without a DOM. Several soft lobes and noise break up the usual round sprite.
export function createDustCloudTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const random = seededRandom(4172);
  const lobes = Array.from({ length: 9 }, () => ({
    x: (random() - 0.5) * 0.9,
    y: (random() - 0.5) * 0.9,
    radius: 0.22 + random() * 0.25,
    strength: 0.45 + random() * 0.55,
  }));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5) / size * 2 - 1;
      const ny = (y + 0.5) / size * 2 - 1;
      let density = 0;
      for (const lobe of lobes) {
        const dx = nx - lobe.x;
        const dy = ny - lobe.y;
        density += Math.exp(-(dx * dx + dy * dy) / (2 * lobe.radius * lobe.radius)) * lobe.strength;
      }
      const cloud = valueNoise(nx * 3 + 4, ny * 3 + 4, 11) * 0.55
        + valueNoise(nx * 7 + 4, ny * 7 + 4, 23) * 0.3
        + valueNoise(nx * 15 + 4, ny * 15 + 4, 37) * 0.15;
      const edge = 1 - smoothStep(0.68, 1, Math.hypot(nx, ny));
      const alpha = clamp01((density * 0.42 + cloud * 0.42 - 0.18) * edge * 1.8);
      const offset = (y * size + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const vertexShader = `
  attribute float aSize;
  attribute float aOpacity;
  attribute float aRotation;
  varying float vOpacity;
  varying float vRotation;
  uniform float uScale;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vOpacity = aOpacity;
    vRotation = aRotation;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = min(aSize * (uScale / max(0.1, -mvPosition.z)), 512.0);
    #include <fog_vertex>
  }
`;

const fragmentShader = `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vOpacity;
  varying float vRotation;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float sine = sin(vRotation);
    float cosine = cos(vRotation);
    vec2 rotated = mat2(cosine, -sine, sine, cosine) * centered + 0.5;
    float alpha = texture2D(uMap, rotated).a * vOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// One bounded point pool renders soft, expanding billboards. Bursts and
// continuous emitters share it so simultaneous effects cannot grow without bound.
export class DustSystem {
  constructor(scene, {
    capacity = DEFAULT_CAPACITY,
    heightAt: sampleHeight = heightAt,
    random = seededRandom(8128),
    texture = createDustCloudTexture(),
    color = SAND_BASE_COLOR,
  } = {}) {
    this.scene = scene;
    this.heightAt = sampleHeight;
    this.random = random;
    this.capacity = capacity;
    this.cursor = 0;
    this.activeCount = 0;
    this.particles = Array.from({ length: capacity }, () => ({
      active: false,
      age: 0,
      lifetime: 1,
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      size: 0,
      growth: 0,
      maxOpacity: 0,
      rotation: 0,
      spin: 0,
      drag: 1,
      buoyancy: 0,
      turbulence: 0,
      seed: 0,
    }));
    this.positions = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.opacities = new Float32Array(capacity);
    this.rotations = new Float32Array(capacity);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aOpacity', new THREE.BufferAttribute(this.opacities, 1));
    this.geometry.setAttribute('aRotation', new THREE.BufferAttribute(this.rotations, 1));
    this.texture = texture;
    const uniforms = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    uniforms.uMap = { value: texture };
    uniforms.uColor = { value: new THREE.Color(color) };
    uniforms.uScale = { value: 1 };
    this.material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'billowing-dust-clouds';
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.points.visible = false;
    scene.add(this.points);
  }

  setViewportHeight(height) {
    if (Number.isFinite(height) && height > 0) this.material.uniforms.uScale.value = height * 0.5;
  }

  spawn(position, {
    count = 1,
    radius = 2,
    innerRadius = 0,
    speed = 4,
    upward = 2,
    size = 3,
    growth = 6,
    lifetime = 3,
    opacity = 0.35,
  } = {}) {
    for (let index = 0; index < count; index += 1) {
      const particleIndex = this.cursor;
      const particle = this.particles[particleIndex];
      this.cursor = (this.cursor + 1) % this.capacity;
      if (!particle.active) this.activeCount += 1;
      const angle = this.random() * TAU;
      const inner = Math.max(0, Math.min(innerRadius, radius));
      const radial = inner + Math.sqrt(this.random()) * (radius - inner);
      const velocity = speed * (0.35 + this.random() * 0.65);
      particle.active = true;
      particle.age = 0;
      particle.lifetime = lifetime * (0.75 + this.random() * 0.5);
      particle.position.set(
        position.x + Math.cos(angle) * radial,
        position.y + this.random() * 0.45,
        position.z + Math.sin(angle) * radial,
      );
      particle.velocity.set(
        Math.cos(angle) * velocity,
        upward * (0.45 + this.random() * 0.55),
        Math.sin(angle) * velocity,
      );
      particle.size = size * (0.7 + this.random() * 0.6);
      particle.growth = growth * (0.7 + this.random() * 0.6);
      particle.maxOpacity = opacity * (0.65 + this.random() * 0.35);
      particle.rotation = this.random() * TAU;
      particle.spin = (this.random() - 0.5) * 0.7;
      particle.drag = 0.65 + this.random() * 0.55;
      particle.buoyancy = 0.12 + this.random() * 0.3;
      particle.turbulence = 0.25 + this.random() * 0.65;
      particle.seed = this.random() * 100;
      this.writeParticle(particleIndex, particle);
    }
    this.points.visible = this.activeCount > 0;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aOpacity.needsUpdate = true;
    this.geometry.attributes.aRotation.needsUpdate = true;
  }

  emit(position, options = {}) {
    this.spawn(position, options);
  }

  burst(position, options = {}) {
    this.emit(position, options);
  }

  writeParticle(index, particle) {
    const offset = index * 3;
    this.positions[offset] = particle.position.x;
    this.positions[offset + 1] = particle.position.y;
    this.positions[offset + 2] = particle.position.z;
    this.sizes[index] = particle.size;
    this.opacities[index] = particle.maxOpacity;
    this.rotations[index] = particle.rotation;
  }

  update(dt) {
    dt = Math.max(0, dt);
    let activeCount = 0;
    for (let index = 0; index < this.capacity; index += 1) {
      const particle = this.particles[index];
      if (!particle.active) {
        this.opacities[index] = 0;
        this.sizes[index] = 0;
        continue;
      }
      particle.age += dt;
      if (particle.age >= particle.lifetime) {
        particle.active = false;
        this.opacities[index] = 0;
        this.sizes[index] = 0;
        continue;
      }
      activeCount += 1;
      const drag = Math.exp(-particle.drag * dt);
      particle.velocity.multiplyScalar(drag);
      particle.velocity.y += particle.buoyancy * dt;
      particle.velocity.x += Math.sin(particle.age * 1.7 + particle.seed) * particle.turbulence * dt;
      particle.velocity.z += Math.cos(particle.age * 1.3 + particle.seed) * particle.turbulence * dt;
      particle.position.addScaledVector(particle.velocity, dt);
      const ground = this.heightAt(particle.position.x, particle.position.z) + 0.12;
      if (particle.position.y < ground) {
        particle.position.y = ground;
        particle.velocity.y = Math.max(0, particle.velocity.y);
      }
      particle.rotation += particle.spin * dt;
      const progress = particle.age / particle.lifetime;
      const fadeIn = smoothStep(0, 0.08, progress);
      const fadeOut = 1 - smoothStep(0.5, 1, progress);
      particle.size += particle.growth * dt * (1 - progress * 0.55);
      this.positions[index * 3] = particle.position.x;
      this.positions[index * 3 + 1] = particle.position.y;
      this.positions[index * 3 + 2] = particle.position.z;
      this.sizes[index] = particle.size;
      this.opacities[index] = particle.maxOpacity * fadeIn * fadeOut;
      this.rotations[index] = particle.rotation;
    }
    this.activeCount = activeCount;
    this.points.visible = activeCount > 0;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aOpacity.needsUpdate = true;
    this.geometry.attributes.aRotation.needsUpdate = true;
  }

  clear() {
    for (const particle of this.particles) particle.active = false;
    this.activeCount = 0;
    this.opacities.fill(0);
    this.sizes.fill(0);
    this.points.visible = false;
    this.geometry.attributes.aOpacity.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
  }

  dispose() {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
