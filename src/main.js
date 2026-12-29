import * as THREE from 'three';
import { attackHitsPlayer, clamp, movementDirection } from './game-logic.js';
import { createTerrain, heightAt, PLAY_AREA, seededRandom } from './terrain.js';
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

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc47d50);
scene.fog = new THREE.Fog(0xc47d50, 58, 195);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 500);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xf4c28e, 0x5b3026, 2.1));
const sunLight = new THREE.DirectionalLight(0xffd2a0, 3.2);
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

function createSky() {
  const geometry = new THREE.SphereGeometry(350, 32, 16);
  const positions = geometry.attributes.position;
  const colors = [];
  const horizon = new THREE.Color(0xe5a36c);
  const zenith = new THREE.Color(0x625967);
  for (let index = 0; index < positions.count; index += 1) {
    const amount = THREE.MathUtils.clamp((positions.getY(index) / 350 + 0.15) / 0.9, 0, 1);
    const color = horizon.clone().lerp(zenith, amount);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    fog: false,
  }));
  scene.add(sky);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(7, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }),
  );
  sun.position.set(-115, 75, -220);
  scene.add(sun);
}

function createScenery() {
  const random = seededRandom(1184);
  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x6e4534, roughness: 1 });
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, 85);
  const dummy = new THREE.Object3D();
  for (let index = 0; index < 85; index += 1) {
    const x = (random() - 0.5) * 200;
    const z = (random() - 0.5) * 200;
    const scale = 0.35 + random() * 1.7;
    dummy.position.set(x, heightAt(x, z) + scale * 0.35, z);
    dummy.scale.set(scale, scale * (0.55 + random() * 0.7), scale);
    dummy.rotation.set(random() * 2, random() * Math.PI, random() * 2);
    dummy.updateMatrix();
    rocks.setMatrixAt(index, dummy.matrix);
  }
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  scene.add(rocks);

  const shrubGeometry = new THREE.ConeGeometry(0.35, 1.8, 5);
  const shrubMaterial = new THREE.MeshStandardMaterial({ color: 0x574333, roughness: 1 });
  const shrubs = new THREE.InstancedMesh(shrubGeometry, shrubMaterial, 45);
  for (let index = 0; index < 45; index += 1) {
    const x = (random() - 0.5) * 195;
    const z = (random() - 0.5) * 195;
    dummy.position.set(x, heightAt(x, z) + 0.7, z);
    dummy.scale.set(0.7 + random(), 0.6 + random() * 1.4, 0.7 + random());
    dummy.rotation.set(0, random() * Math.PI, (random() - 0.5) * 0.3);
    dummy.updateMatrix();
    shrubs.setMatrixAt(index, dummy.matrix);
  }
  scene.add(shrubs);
}

createSky();
scene.add(createTerrain());
createScenery();

const sandCount = 420;
const sandPositions = new Float32Array(sandCount * 3);
const sandRandom = seededRandom(72);
for (let index = 0; index < sandCount; index += 1) {
  sandPositions[index * 3] = (sandRandom() - 0.5) * 150;
  sandPositions[index * 3 + 1] = sandRandom() * 18;
  sandPositions[index * 3 + 2] = (sandRandom() - 0.5) * 150;
}
const sandGeometry = new THREE.BufferGeometry();
sandGeometry.setAttribute('position', new THREE.BufferAttribute(sandPositions, 3));
const sand = new THREE.Points(sandGeometry, new THREE.PointsMaterial({
  color: 0xf2c38c,
  size: 0.16,
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
}));
scene.add(sand);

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
  keys.clear();
  threatLabel.textContent = '';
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
  updateHud();
  if (player.health === 0) endGame();
  else showMessage('CAUGHT IN THE SAND — KEEP MOVING', 2.5);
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

  const warning = attacks.some((attack) => !attack.struck);
  threatLabel.textContent = warning ? 'SANDWORM SURFACING — MOVE!' : '';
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
  updateHud();
}

function updateAmbient(dt) {
  sand.rotation.y += dt * 0.018;
  sand.position.set(player.position.x, player.position.y - 1.7, player.position.z);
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
  renderer.render(scene, camera);
}
animate();
