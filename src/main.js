import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { attackHitsPlayer, clamp, horizontalDistance, movementDirection } from './game-logic.js';
import {
  createDistantTerrain,
  createRockGeometry,
  createTerrain,
  heightAt,
  PLAY_AREA,
  seededRandom,
} from './terrain.js';
import { createRockTexture, createSandTexture, createSkyboxTexture } from './textures.js';
import { ATTACK_DURATION, ATTACK_RADIUS, SandwormVisual, WARNING_DURATION } from './worm.js';

const canvas = document.querySelector('#world');
const startScreen = document.querySelector('#start-screen');
const pauseScreen = document.querySelector('#pause-screen');
const startButton = document.querySelector('#start-button');
const resumeButton = document.querySelector('#resume-button');
const hud = document.querySelector('#hud');
const healthFill = document.querySelector('#health-fill');
const healthValue = document.querySelector('#health-value');
const attackCountLabel = document.querySelector('#attack-count');
const dodgeLabel = document.querySelector('#dodge-label');
const threatLabel = document.querySelector('#threat');
const messageLabel = document.querySelector('#message');
const loadingLabel = document.querySelector('#loading');
const damageFlash = document.querySelector('#damage-flash');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd18a5c);
scene.fog = new THREE.Fog(0xd18a5c, 100, 650);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xffd2a1, 0x4b2c2a, 1.9));
const sunLight = new THREE.DirectionalLight(0xffc17d, 3.5);
sunLight.position.set(-45, 70, 25);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -65;
sunLight.shadow.camera.right = 65;
sunLight.shadow.camera.top = 65;
sunLight.shadow.camera.bottom = -65;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 180;
scene.add(sunLight);
scene.add(sunLight.target);

function createSkybox() {
  scene.background = createSkyboxTexture();

  const sunPosition = new THREE.Vector3(-115, 75, -220);
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(7, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }),
  );
  sun.position.copy(sunPosition);
  scene.add(sun);

  // A generated radial texture gives the sun a soft halo without an image asset.
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const context = glowCanvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 244, 204, 1)');
  gradient.addColorStop(0.12, 'rgba(255, 205, 133, 0.85)');
  gradient.addColorStop(0.4, 'rgba(255, 157, 86, 0.22)');
  gradient.addColorStop(1, 'rgba(255, 130, 70, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xffc27d,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }));
  glow.position.copy(sunPosition);
  glow.scale.set(90, 90, 1);
  scene.add(glow);
}

function createScenery() {
  const random = seededRandom(1184);
  const rockTextures = createRockTexture();
  const rockGeometry = createRockGeometry();
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: rockTextures.map,
    bumpMap: rockTextures.bumpMap,
    bumpScale: 0.24,
    roughness: 0.94,
    metalness: 0,
  });
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, 180);
  const dummy = new THREE.Object3D();
  const rockColor = new THREE.Color();
  for (let index = 0; index < 180; index += 1) {
    const x = (random() - 0.5) * 460;
    const z = (random() - 0.5) * 460;
    const scale = 0.45 + random() * 2.8;
    dummy.position.set(x, heightAt(x, z) + scale * 0.35, z);
    dummy.scale.set(scale, scale * (0.55 + random() * 0.7), scale);
    dummy.rotation.set(random() * 2, random() * Math.PI, random() * 2);
    dummy.updateMatrix();
    rocks.setMatrixAt(index, dummy.matrix);
    rockColor.setHSL(0.07 + random() * 0.025, 0.18 + random() * 0.18, 0.38 + random() * 0.22);
    rocks.setColorAt(index, rockColor);
  }
  rocks.instanceColor.needsUpdate = true;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  scene.add(rocks);

  const shrubGeometry = new THREE.ConeGeometry(0.35, 1.8, 5);
  const shrubMaterial = new THREE.MeshStandardMaterial({ color: 0x574333, roughness: 1 });
  const shrubs = new THREE.InstancedMesh(shrubGeometry, shrubMaterial, 100);
  for (let index = 0; index < 100; index += 1) {
    const x = (random() - 0.5) * 450;
    const z = (random() - 0.5) * 450;
    dummy.position.set(x, heightAt(x, z) + 0.7, z);
    dummy.scale.set(0.7 + random(), 0.6 + random() * 1.4, 0.7 + random());
    dummy.rotation.set(0, random() * Math.PI, (random() - 0.5) * 0.3);
    dummy.updateMatrix();
    shrubs.setMatrixAt(index, dummy.matrix);
  }
  scene.add(shrubs);
}

createSkybox();
scene.add(createDistantTerrain());
scene.add(createTerrain(createSandTexture()));
createScenery();

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.32,
  0.55,
  0.86,
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
const cinematicPass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    vignetteStrength: { value: 0.32 },
    saturation: { value: 1.08 },
    contrast: { value: 1.04 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float vignetteStrength;
    uniform float saturation;
    uniform float contrast;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      float luma = dot(texel.rgb, vec3(0.299, 0.587, 0.114));
      vec3 graded = mix(vec3(luma), texel.rgb, saturation);
      graded = (graded - 0.5) * contrast + 0.5;
      float distanceFromCenter = distance(vUv, vec2(0.5));
      float vignette = 1.0 - smoothstep(0.25, 0.72, distanceFromCenter) * vignetteStrength;
      float grain = fract(sin(dot(vUv + vec2(time * 0.001), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      graded += grain * 0.012;
      gl_FragColor = vec4(max(graded, vec3(0.0)) * vignette, texel.a);
    }
  `,
});
composer.addPass(cinematicPass);

const sandCount = 650;
const sandPositions = new Float32Array(sandCount * 3);
const sandSpeeds = new Float32Array(sandCount);
const sandRandom = seededRandom(72);
for (let index = 0; index < sandCount; index += 1) {
  sandPositions[index * 3] = (sandRandom() - 0.5) * 150;
  sandPositions[index * 3 + 1] = sandRandom() * 18;
  sandPositions[index * 3 + 2] = (sandRandom() - 0.5) * 150;
  sandSpeeds[index] = sandRandom() * 4;
}
const sandGeometry = new THREE.BufferGeometry();
sandGeometry.setAttribute('position', new THREE.BufferAttribute(sandPositions, 3));
const sand = new THREE.Points(sandGeometry, new THREE.PointsMaterial({
  color: 0xf2c38c,
  size: 0.14,
  transparent: true,
  opacity: 0.48,
  depthWrite: false,
}));
const sandField = new THREE.Group();
sandField.add(sand);
scene.add(sandField);

// Fine horizontal streaks make the wind direction readable at a glance.
const streakCount = 90;
const streakPositions = new Float32Array(streakCount * 6);
const streakSpeeds = new Float32Array(streakCount);
const streakLengths = new Float32Array(streakCount);
for (let index = 0; index < streakCount; index += 1) {
  const x = (sandRandom() - 0.5) * 150;
  const y = 0.2 + sandRandom() * 10;
  const z = (sandRandom() - 0.5) * 150;
  const length = 1.5 + sandRandom() * 3;
  streakPositions.set([x, y, z, x + length, y, z + 0.3], index * 6);
  streakSpeeds[index] = sandRandom() * 5;
  streakLengths[index] = length;
}
const streakGeometry = new THREE.BufferGeometry();
streakGeometry.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
const streaks = new THREE.LineSegments(streakGeometry, new THREE.LineBasicMaterial({
  color: 0xf4c28e,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
}));
sandField.add(streaks);

const player = {
  position: new THREE.Vector3(0, heightAt(0, 18), 18),
  health: 100,
  dodgeTime: 0,
  dodgeCooldown: 0,
  invulnerable: 0,
  dodgeDirection: new THREE.Vector3(),
};
const keys = new Set();
const attacks = [];
let yaw = 0;
let pitch = 0;
let started = false;
let paused = false;
let gameOver = false;
let pointerLocked = false;
let attackTimer = 6;
let survivedAttacks = 0;
let messageTimer = 0;
let walkTime = 0;
let ambientTime = 0;
let damageFlashTimer = 0;
let cameraShake = 0;

function updateHud() {
  healthValue.textContent = Math.ceil(player.health);
  healthFill.style.width = `${player.health}%`;
  healthFill.style.background = player.health < 35 ? '#e66f4e' : '#e3bd82';
  attackCountLabel.textContent = survivedAttacks;
  dodgeLabel.textContent = player.dodgeCooldown > 0 ? `DODGE ${player.dodgeCooldown.toFixed(1)}s` : 'DODGE READY';
}

function showMessage(text, duration = 2) {
  messageLabel.textContent = text;
  messageTimer = duration;
}

function clearAttacks() {
  for (const attack of attacks) attack.visual.dispose();
  attacks.length = 0;
}

function resetGame() {
  clearAttacks();
  player.position.set(0, heightAt(0, 18), 18);
  player.health = 100;
  player.dodgeTime = 0;
  player.dodgeCooldown = 0;
  player.invulnerable = 0;
  yaw = 0;
  pitch = 0;
  attackTimer = 6;
  survivedAttacks = 0;
  messageTimer = 0;
  damageFlashTimer = 0;
  cameraShake = 0;
  damageFlash.style.opacity = '0';
  keys.clear();
  threatLabel.textContent = '';
  threatLabel.classList.remove('active');
  messageLabel.textContent = '';
  startScreen.querySelector('.eyebrow').textContent = 'A FIRST-PERSON DESERT EXPERIENCE';
  startScreen.querySelector('.intro').innerHTML = 'Walk the dunes. Watch the ground.<br />When a worm surfaces, get clear.';
  startButton.innerHTML = 'ENTER THE DESERT <span>→</span>';
  updateHud();
}

function startGame() {
  if (gameOver) resetGame();
  gameOver = false;
  started = true;
  paused = false;
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  canvas.requestPointerLock?.();
  showMessage('FOLLOW THE DUNES. WATCH THE GROUND.', 3);
}

function endGame() {
  started = false;
  gameOver = true;
  paused = false;
  keys.clear();
  hud.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  startScreen.classList.remove('hidden');
  startScreen.querySelector('.eyebrow').textContent = 'THE DESERT CLAIMS ANOTHER WALKER';
  startScreen.querySelector('.intro').innerHTML = 'Your journey ends in the sand.<br />The dunes will wait for your return.';
  startButton.innerHTML = 'WALK AGAIN <span>→</span>';
  document.exitPointerLock?.();
}

function tryDodge() {
  if (!started || paused || player.dodgeCooldown > 0 || player.dodgeTime > 0) return;
  const direction = movementDirection(keys, yaw);
  if (direction.x === 0 && direction.z === 0) {
    direction.x = -Math.sin(yaw);
    direction.z = -Math.cos(yaw);
  }
  player.dodgeDirection.set(direction.x, 0, direction.z);
  player.dodgeTime = 0.24;
  player.dodgeCooldown = 1.15;
  player.invulnerable = 0.38;
  showMessage('DODGE', 0.7);
}

function spawnAttack() {
  const target = player.position.clone();
  const visual = new SandwormVisual(scene, target);
  attacks.push({ target, visual, age: 0, struck: false });
  threatLabel.textContent = 'SANDWORM SURFACING — MOVE!';
}

function damagePlayer(amount) {
  if (player.invulnerable > 0) return;
  player.health = Math.max(0, player.health - amount);
  damageFlashTimer = 0.5;
  cameraShake = Math.max(cameraShake, 0.35);
  updateHud();
  if (player.health === 0) endGame();
  else showMessage('CAUGHT IN THE SAND — KEEP MOVING', 2.5);
}

function threatDirection(attack) {
  const dx = attack.target.x - player.position.x;
  const dz = attack.target.z - player.position.z;
  const forward = dx * -Math.sin(yaw) + dz * -Math.cos(yaw);
  const right = dx * Math.cos(yaw) + dz * -Math.sin(yaw);
  const direction = Math.abs(right) > Math.abs(forward)
    ? (right > 0 ? 'RIGHT' : 'LEFT')
    : (forward > 0 ? 'AHEAD' : 'BEHIND');
  return `${direction} · ${Math.round(horizontalDistance(player.position, attack.target))}m`;
}

function updateAttacks(dt) {
  attackTimer -= dt;
  if (attackTimer <= 0 && attacks.length < 2) {
    spawnAttack();
    attackTimer = 10 + Math.random() * 5;
  }

  for (let index = attacks.length - 1; index >= 0; index -= 1) {
    const attack = attacks[index];
    attack.age += dt;
    attack.visual.update(attack.age);
    if (!attack.struck && attack.age >= WARNING_DURATION) {
      attack.struck = true;
      const distance = horizontalDistance(player.position, attack.target);
      cameraShake = Math.max(cameraShake, distance < 20 ? 0.28 : 0.08);
      if (attackHitsPlayer(player.position, attack.target, ATTACK_RADIUS, player.invulnerable > 0)) {
        damagePlayer(34);
      } else {
        survivedAttacks += 1;
        showMessage('DODGED — THE WORM PASSES', 2);
        updateHud();
      }
    }
    if (attack.age >= ATTACK_DURATION) {
      attack.visual.dispose();
      attacks.splice(index, 1);
    }
  }

  const warningAttack = attacks.find((attack) => !attack.struck);
  threatLabel.textContent = warningAttack
    ? `SANDWORM SURFACING — ${threatDirection(warningAttack)}`
    : '';
  threatLabel.classList.toggle('active', Boolean(warningAttack));
}

function updatePlayer(dt) {
  player.dodgeTime = Math.max(0, player.dodgeTime - dt);
  player.dodgeCooldown = Math.max(0, player.dodgeCooldown - dt);
  player.invulnerable = Math.max(0, player.invulnerable - dt);

  const direction = movementDirection(keys, yaw);
  let speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 11 : 6.5;
  if (player.dodgeTime > 0) {
    direction.x = player.dodgeDirection.x;
    direction.z = player.dodgeDirection.z;
    speed = 20;
  }
  const moving = direction.x !== 0 || direction.z !== 0;
  if (moving) {
    player.position.x = clamp(player.position.x + direction.x * speed * dt, -PLAY_AREA, PLAY_AREA);
    player.position.z = clamp(player.position.z + direction.z * speed * dt, -PLAY_AREA, PLAY_AREA);
    walkTime += dt * (player.dodgeTime > 0 ? 18 : speed);
  }
  player.position.y = heightAt(player.position.x, player.position.z);
  const bob = moving ? Math.sin(walkTime) * 0.045 : 0;
  camera.position.set(player.position.x, player.position.y + 1.7 + bob, player.position.z);
  camera.rotation.x = pitch;
  camera.rotation.y = yaw;
  if (cameraShake > 0) {
    camera.position.x += Math.sin(ambientTime * 73) * cameraShake * 0.18;
    camera.position.y += Math.cos(ambientTime * 91) * cameraShake * 0.12;
    camera.position.z += Math.sin(ambientTime * 67) * cameraShake * 0.18;
    camera.rotation.z = Math.sin(ambientTime * 60) * cameraShake * 0.015;
    cameraShake = Math.max(0, cameraShake - dt);
  } else {
    camera.rotation.z = 0;
  }
  updateHud();
}

function updateAmbient(dt) {
  ambientTime += dt;
  const sandAttribute = sandGeometry.attributes.position;
  for (let index = 0; index < sandCount; index += 1) {
    const offset = index * 3;
    let x = sandPositions[offset] + dt * (4 + sandSpeeds[index]);
    let y = sandPositions[offset + 1] + Math.sin(ambientTime * 2 + index) * dt * 0.35;
    let z = sandPositions[offset + 2] + dt * (1.5 + sandSpeeds[index] * 0.25);
    if (x > 75) x = -75;
    if (z > 75) z = -75;
    if (y > 18) y = 0;
    if (y < 0) y = 18;
    sandPositions[offset] = x;
    sandPositions[offset + 1] = y;
    sandPositions[offset + 2] = z;
  }
  sandAttribute.needsUpdate = true;

  const streakAttribute = streakGeometry.attributes.position;
  for (let index = 0; index < streakCount; index += 1) {
    const offset = index * 6;
    let x = streakPositions[offset] + dt * (10 + streakSpeeds[index]);
    let y = streakPositions[offset + 1] + Math.sin(ambientTime * 3 + index) * dt * 0.15;
    let z = streakPositions[offset + 2] + dt * 2;
    if (x > 75) x = -75;
    if (z > 75) z = -75;
    if (y > 16) y = 0.2;
    if (y < 0.2) y = 16;
    const length = streakLengths[index];
    streakPositions[offset] = x;
    streakPositions[offset + 1] = y;
    streakPositions[offset + 2] = z;
    streakPositions[offset + 3] = x + length;
    streakPositions[offset + 4] = y;
    streakPositions[offset + 5] = z + 0.3;
  }
  streakAttribute.needsUpdate = true;

  sandField.position.set(player.position.x, player.position.y - 1.7, player.position.z);
  sunLight.position.set(player.position.x - 45, player.position.y + 70, player.position.z + 25);
  sunLight.target.position.set(player.position.x, player.position.y, player.position.z);
  sunLight.target.updateMatrixWorld();

  if (damageFlashTimer > 0) {
    damageFlashTimer = Math.max(0, damageFlashTimer - dt);
    damageFlash.style.opacity = String((damageFlashTimer / 0.5) * 0.65);
  } else {
    damageFlash.style.opacity = '0';
  }

  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) messageLabel.textContent = '';
  }
}

document.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'Space' && !event.repeat) tryDodge();
});
document.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('mousemove', (event) => {
  if (!pointerLocked || !started || paused) return;
  yaw -= event.movementX * 0.002;
  pitch = clamp(pitch - event.movementY * 0.002, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (!started) return;
  paused = !pointerLocked;
  pauseScreen.classList.toggle('hidden', pointerLocked);
  if (paused) keys.clear();
});
canvas.addEventListener('click', () => {
  if (started && !pointerLocked) canvas.requestPointerLock?.();
});
startButton.addEventListener('click', startGame);
resumeButton.addEventListener('click', () => canvas.requestPointerLock?.());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

resetGame();
camera.position.set(player.position.x, player.position.y + 1.7, player.position.z);
camera.rotation.set(pitch, yaw, 0);
loadingLabel.remove();
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (started && !paused) {
    updatePlayer(dt);
    updateAttacks(dt);
  }
  updateAmbient(dt);
  cinematicPass.uniforms.time.value = ambientTime;
  composer.render();
}
animate();
