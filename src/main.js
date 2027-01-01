import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import Stats from 'stats.js';
import { createPostProcessing } from './post-processing.js';
import { createEnvironment } from './environment.js';
import { createCrashedHarvester, loadHarvesterModel } from './harvester.js';
import { createMountainLayers } from './mountains.js';
import {
  adjustOrnithopterCameraDistance,
  flightControlsFromKeys,
  loadOrnithopterModel,
  ORNITHOPTER_CAMERA_DISTANCE,
  ORNITHOPTER_ENTER_RADIUS,
  ORNITHOPTER_LENGTH,
  LANDING_PROMPT_HEIGHT,
  OrnithopterVehicle,
} from './ornithopter.js';
import { loadOrnithopterAudio } from './ornithopter-audio.js';
import { loadSoundscape } from './soundscape.js';
import {
  CollisionDebugView,
  downloadCanvasScreenshot,
  formatCoordinates,
  formatViewAngles,
  updateFreeFlight,
} from './debug.js';
import { DebrisField } from './physics.js';
import { DustSystem } from './dust.js';
import {
  attackHasLineOfSight,
  attackHitsPlayer,
  clamp,
  findSafePlayerExit,
  horizontalDistance,
  jumpPlayer,
  movementDirection,
  updatePlayerMotion,
} from './game-logic.js';
import {
  createDistantTerrain,
  createTerrain,
  heightAt,
  PLAY_AREA,
  seededRandom,
  WIND_DIRECTION,
} from './terrain.js';
import { createSandTexture } from './textures.js';
import {
  ATTACK_DURATION,
  ATTACK_RADIUS,
  ATTACK_INTERVAL_MAX,
  ATTACK_INTERVAL_MIN,
  loadSandwormModel,
  SandwormVisual,
  WARNING_DURATION,
  ERUPTION_PLAYBACK_RATE,
  sandwormShakeIntensity,
} from './worm.js';

const canvas = document.querySelector('#world');
const startScreen = document.querySelector('#start-screen');
const pauseScreen = document.querySelector('#pause-screen');
const startButton = document.querySelector('#start-button');
const resumeButton = document.querySelector('#resume-button');
const hud = document.querySelector('#hud');
const healthFill = document.querySelector('#health-fill');
const healthValue = document.querySelector('#health-value');
const attackCountLabel = document.querySelector('#attack-count');
const jumpLabel = document.querySelector('#jump-label');
const abilityKey = document.querySelector('#ability-key');
const abilityDescription = document.querySelector('#ability-description');
const threatLabel = document.querySelector('#threat');
const messageLabel = document.querySelector('#message');
const loadingLabel = document.querySelector('#loading');
const damageFlash = document.querySelector('#damage-flash');
const flightData = document.querySelector('#flight-data');
const flightSpeed = document.querySelector('#flight-speed');
const flightAltitude = document.querySelector('#flight-altitude');
const debugCoordinates = document.querySelector('#debug-coordinates');
const debugPosition = document.querySelector('#debug-position');
const debugView = document.querySelector('#debug-view');
const freeFlightToggle = document.querySelector('#debug-free-flight');
const coordinatesToggle = document.querySelector('#debug-coordinates-toggle');
const collisionsToggle = document.querySelector('#debug-collisions-toggle');
const screenshotButton = document.querySelector('#screenshot-button');
const debugStatus = document.querySelector('#debug-status');

let sandwormModel;
let harvesterModel;
let ornithopterAsset;
let ornithopterAudio;
let soundscape;
try {
  [sandwormModel, harvesterModel, ornithopterAsset, ornithopterAudio, soundscape] = await Promise.all([
    loadSandwormModel(),
    loadHarvesterModel(),
    loadOrnithopterModel(),
    loadOrnithopterAudio().catch((error) => {
      console.warn('Ornithopter audio could not be initialized; continuing without it.', error);
      return null;
    }),
    loadSoundscape().catch((error) => {
      console.warn('Soundscape could not be initialized; continuing without it.', error);
      return null;
    }),
  ]);
} catch (error) {
  loadingLabel.textContent = 'DESERT MODEL FAILED TO LOAD';
  throw error;
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const stats = new Stats();
stats.dom.id = 'performance-monitor';
stats.dom.style.top = '64px';
stats.dom.style.left = '12px';
const gpuPanel = stats.addPanel(new Stats.Panel('GPU', '#fc6', '#210'));
const cpuPanel = stats.addPanel(new Stats.Panel('CPU', '#6cf', '#012'));
const ramPanel = globalThis.performance?.memory
  ? stats.addPanel(new Stats.Panel('RAM', '#f8a', '#210'))
  : null;
const gl = renderer.getContext();
const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpuName = gpuInfo
  ? gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL)
  : 'GPU name unavailable';
stats.dom.title = `GPU: ${gpuName}. GPU shows draw calls, CPU shows JavaScript frame time, and RAM shows JS heap—not total system usage. Web pages do not expose true utilization or total RAM.`;
document.body.appendChild(stats.dom);
renderer.info.autoReset = false;
let detailedStatsTimer = 0;
let detailedStatsPrevious = performance.now();
let cpuFrameTotal = 0;
let cpuFrameCount = 0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd8c3a5);
scene.fog = new THREE.FogExp2(0xd8c3a5, 0.00042);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 2500);
camera.rotation.order = 'YXZ';

// The sun is upwind and low, so gentle windward faces catch light while the
// downwind slip faces fall into cooler shadow. Keep the sky and light aligned.
const SUN_OFFSET = new THREE.Vector3(-WIND_DIRECTION.x * 180, 65, -WIND_DIRECTION.z * 180);
scene.add(new THREE.HemisphereLight(0xcbd5e2, 0x6b5140, 1.25));
const sunLight = new THREE.DirectionalLight(0xffd6a0, 3.0);
sunLight.position.copy(SUN_OFFSET);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -90;
sunLight.shadow.camera.right = 90;
sunLight.shadow.camera.top = 90;
sunLight.shadow.camera.bottom = -90;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 350;
scene.add(sunLight);
scene.add(sunLight.target);

function createSkybox() {
  // The atmospheric shader is continuous across the box faces and contains no terrain.
  const sky = new Sky();
  sky.scale.setScalar(10000);
  sky.frustumCulled = false;
  const sunDirection = SUN_OFFSET.clone().normalize();
  const uniforms = sky.material.uniforms;
  uniforms.turbidity.value = 4;
  uniforms.rayleigh.value = 1.4;
  uniforms.mieCoefficient.value = 0.008;
  uniforms.mieDirectionalG.value = 0.86;
  uniforms.sunPosition.value.copy(sunDirection);
  scene.add(sky);
}

createSkybox();
scene.add(createDistantTerrain());
scene.add(createMountainLayers());
scene.add(createTerrain(createSandTexture()));
const environment = createEnvironment();
scene.add(environment);
const rockColliders = environment.userData.rockColliders;
const harvester = createCrashedHarvester(harvesterModel);
scene.add(harvester.group);
rockColliders.push(...harvester.colliders);
const dust = new DustSystem(scene, { heightAt });
dust.setViewportHeight(renderer.getDrawingBufferSize(new THREE.Vector2()).y);
const ornithopter = new OrnithopterVehicle(ornithopterAsset, {
  heightAt,
  colliders: rockColliders,
  audio: ornithopterAudio,
  dust,
});
scene.add(ornithopter.group);
// The parked aircraft is solid to the walker, but is not added to the attack
// occluders so the existing sandworm line-of-sight behavior stays unchanged.
// Keep the walker's established fuselage-only aircraft collision. The full
// animated hull is used separately when choosing a safe exit position.
const movementColliders = [...rockColliders, ornithopter.collider];
const exitColliders = [...rockColliders, ...ornithopter.colliders];
function setOrnithopterCollidersActive(active) {
  const index = movementColliders.indexOf(ornithopter.collider);
  if (active && index < 0) movementColliders.push(ornithopter.collider);
  if (!active && index >= 0) movementColliders.splice(index, 1);
}
const debris = new DebrisField(scene);
const collisionDebug = new CollisionDebugView(scene);
collisionDebug.setStaticColliders(rockColliders);

const composer = createPostProcessing(renderer, scene, camera);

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
  depthTest: true,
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
  depthTest: true,
  depthWrite: false,
}));
sandField.add(streaks);

const player = {
  position: new THREE.Vector3(0, heightAt(0, 18), 18),
  health: 100,
  verticalVelocity: 0,
  grounded: true,
  moving: false,
};
const keys = new Set();
const attacks = [];
let yaw = 0;
let pitch = 0;
let ornithopterLookYaw = 0;
let ornithopterLookPitch = -0.18;
let ornithopterCameraDistance = ORNITHOPTER_CAMERA_DISTANCE;
let started = false;
let paused = false;
let inOrnithopter = false;
let exitPending = false;
let gameOver = false;
let pointerLocked = false;
let attackTimer = ATTACK_INTERVAL_MIN;
let survivedAttacks = 0;
let messageTimer = 0;
let walkTime = 0;
let ambientTime = 0;
let damageFlashTimer = 0;
let sandwormCameraShake = 0;
const debug = { freeFlight: false, coordinates: false, collisions: false };
const debugCameraPosition = new THREE.Vector3();
let screenshotRequested = false;

function updateHud() {
  const flying = inOrnithopter && ornithopter.mode === 'flying' && !debug.freeFlight;
  flightData.classList.toggle('hidden', !flying);
  if (flying) {
    const readouts = ornithopter.flightReadouts();
    flightSpeed.textContent = readouts.speed.toFixed(0);
    flightAltitude.textContent = readouts.altitude.toFixed(1);
  }
  healthValue.textContent = Math.ceil(player.health);
  healthFill.style.width = `${player.health}%`;
  healthFill.style.background = player.health < 35 ? '#e66f4e' : '#e3bd82';
  attackCountLabel.textContent = survivedAttacks;
  debugCoordinates.classList.toggle('hidden', !debug.coordinates);
  if (debug.coordinates) {
    const position = debug.freeFlight ? debugCameraPosition : player.position;
    const state = debug.freeFlight
      ? 'FREE FLIGHT'
      : inOrnithopter ? ornithopter.mode.toUpperCase() : player.grounded ? 'GROUNDED' : 'AIRBORNE';
    debugPosition.textContent = formatCoordinates(position);
    debugView.textContent = `${formatViewAngles(yaw, pitch)} · ${state}`;
  }
  const nearOrnithopter = !inOrnithopter
    && horizontalDistance(player.position, ornithopter.position) <= ORNITHOPTER_ENTER_RADIUS;
  if (debug.freeFlight) {
    abilityKey.textContent = 'FREE';
    jumpLabel.textContent = 'DEBUG FLIGHT';
    abilityDescription.textContent = 'WASD + mouse · Space up · Shift down';
  } else if (inOrnithopter) {
    if (ornithopter.mode === 'flying' && ornithopter.canRequestLanding()) {
      abilityKey.textContent = 'E';
      jumpLabel.textContent = 'Press E to land';
      abilityDescription.textContent = 'Touchdown, then power down';
    } else if (ornithopter.mode === 'flying') {
      const low = ornithopter.altitudeAboveGround() <= LANDING_PROMPT_HEIGHT;
      abilityKey.textContent = low ? 'E' : 'WASD';
      jumpLabel.textContent = low ? 'UNSAFE LANDING' : 'ORNITHOPTER IN FLIGHT';
      abilityDescription.textContent = low
        ? 'Find gentle ground with wing clearance'
        : 'Space / Shift climb or descend · mouse to look around';
    } else {
      abilityKey.textContent = 'AUTO';
      jumpLabel.textContent = ornithopter.mode === 'starting'
        ? 'STARTING ORNITHOPTER'
        : ornithopter.mode === 'liftoff'
          ? 'LIFTING OFF'
          : ornithopter.mode === 'powerdown' ? 'POWERING DOWN' : 'TOUCHDOWN';
      abilityDescription.textContent = ornithopter.mode === 'touchdown'
        ? 'Landing gear extending · power-down follows'
        : ornithopter.mode === 'powerdown'
          ? 'Stay seated until power-down and landing audio finish'
          : 'Controls unlock after the liftoff animation';
    }
  } else if (nearOrnithopter && ornithopter.mode === 'parked') {
    abilityKey.textContent = 'E';
    jumpLabel.textContent = 'Press E to pilot';
    abilityDescription.textContent = 'Take off and fly over the dunes';
  } else if (nearOrnithopter && ornithopter.mode === 'powerdown') {
    abilityKey.textContent = 'WAIT';
    jumpLabel.textContent = 'POWERING DOWN';
    abilityDescription.textContent = 'Press E to pilot when the aircraft is ready';
  } else {
    abilityKey.textContent = 'SPACE';
    jumpLabel.textContent = player.grounded ? 'JUMP READY' : 'AIRBORNE';
    abilityDescription.textContent = 'Jump onto rocks and cross the dunes';
  }
}

function showMessage(text, duration = 2) {
  messageLabel.textContent = text;
  messageTimer = duration;
}

function clearAttacks() {
  for (const attack of attacks) attack.visual.dispose();
  attacks.length = 0;
  soundscape?.stop('eruption');
  soundscape?.stop('burst');
  sandwormCameraShake = 0;
}

function resetGame() {
  clearAttacks();
  debug.freeFlight = false;
  freeFlightToggle.checked = false;
  screenshotRequested = false;
  soundscape?.reset();
  debris.clear();
  dust.clear();
  inOrnithopter = false;
  exitPending = false;
  ornithopterLookYaw = 0;
  ornithopterLookPitch = -0.18;
  ornithopterCameraDistance = ORNITHOPTER_CAMERA_DISTANCE;
  ornithopterAudio?.setDistance?.(ORNITHOPTER_CAMERA_DISTANCE);
  ornithopter.reset();
  setOrnithopterCollidersActive(true);
  player.position.set(0, heightAt(0, 18), 18);
  player.health = 100;
  player.verticalVelocity = 0;
  player.grounded = true;
  player.moving = false;
  yaw = 0;
  pitch = 0;
  attackTimer = ATTACK_INTERVAL_MIN;
  survivedAttacks = 0;
  messageTimer = 0;
  damageFlashTimer = 0;
  sandwormCameraShake = 0;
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

function syncAudio() {
  const active = started && !paused;
  if (active) soundscape?.startWind();
  const operation = active
    ? Promise.all([ornithopterAudio?.unlock?.(), soundscape?.unlock?.()])
    : Promise.all([ornithopterAudio?.suspend?.(), soundscape?.suspend?.()]);
  operation.catch(() => {});
}

function startGame() {
  if (gameOver) resetGame();
  gameOver = false;
  started = true;
  paused = false;
  syncAudio();
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  canvas.requestPointerLock?.();
  showMessage('FOLLOW THE DUNES. WATCH THE GROUND.', 3);
}

function endGame() {
  started = false;
  inOrnithopter = false;
  exitPending = false;
  gameOver = true;
  paused = false;
  sandwormCameraShake = 0;
  soundscape?.reset();
  syncAudio();
  keys.clear();
  hud.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  startScreen.classList.remove('hidden');
  startScreen.querySelector('.eyebrow').textContent = 'THE DESERT CLAIMS ANOTHER WALKER';
  startScreen.querySelector('.intro').innerHTML = 'Your journey ends in the sand.<br />The dunes will wait for your return.';
  startButton.innerHTML = 'WALK AGAIN <span>→</span>';
  document.exitPointerLock?.();
}

function enterOrnithopter() {
  if (!started || paused || inOrnithopter || ornithopter.mode !== 'parked') return;
  if (horizontalDistance(player.position, ornithopter.position) > ORNITHOPTER_ENTER_RADIUS) return;
  if (!ornithopter.enter()) return;
  inOrnithopter = true;
  exitPending = false;
  // Remove active worms instead of freezing them mid-strike. The attack timer
  // stays paused and resumes with its remaining delay after the player exits.
  clearAttacks();
  threatLabel.textContent = '';
  threatLabel.classList.remove('active');
  ornithopterLookYaw = 0;
  ornithopterLookPitch = -0.18;
  ornithopterCameraDistance = ORNITHOPTER_CAMERA_DISTANCE;
  ornithopterAudio?.setDistance?.(ORNITHOPTER_CAMERA_DISTANCE);
  yaw = ornithopter.yaw - Math.PI / 2;
  pitch = ornithopterLookPitch;
  setOrnithopterCollidersActive(false);
  keys.clear();
  player.verticalVelocity = 0;
  player.grounded = false;
  showMessage('STARTING — CONTROLS UNLOCK AFTER LIFTOFF', 2.5);
}

function exitOrnithopter() {
  const forward = ornithopter.forwardVector();
  setOrnithopterCollidersActive(true);
  const exitPosition = findSafePlayerExit({
    origin: ornithopter.position,
    forward,
    colliders: exitColliders,
    heightAt,
    playArea: PLAY_AREA,
    distance: ORNITHOPTER_LENGTH * 0.65 + 2,
  });
  if (!exitPosition) {
    // Keep the cockpit view and retry on the next power-down frame. An
    // unchecked fallback could place the walker inside a rock or hull.
    exitPending = true;
    showMessage('NO SAFE EXIT — SEARCHING FOR CLEAR GROUND', 2);
    return;
  }
  exitPending = false;
  inOrnithopter = false;
  player.position.copy(exitPosition);
  player.verticalVelocity = 0;
  player.grounded = true;
  player.moving = false;
  yaw = ornithopter.yaw - Math.PI / 2;
  pitch = 0;
  keys.clear();
  showMessage('ORNITHOPTER READY — PRESS E TO PILOT', 3);
}

function tryJump() {
  if (!started || paused || inOrnithopter || debug.freeFlight) return;
  if (jumpPlayer(player)) showMessage('JUMP', 0.5);
}

function spawnAttack() {
  const target = player.position.clone();
  const visual = new SandwormVisual(scene, target, sandwormModel, dust);
  attacks.push({ target, visual, age: 0, struck: false });
  soundscape?.playEruption({
    distance: horizontalDistance(player.position, target),
    playbackRate: ERUPTION_PLAYBACK_RATE,
  });
  threatLabel.textContent = 'SANDWORM SURFACING — MOVE!';
}

function damagePlayer(amount) {
  if (inOrnithopter || debug.freeFlight) return;
  player.health = Math.max(0, player.health - amount);
  damageFlashTimer = 0.5;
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
  if (debug.freeFlight || inOrnithopter) {
    sandwormCameraShake = 0;
    threatLabel.textContent = '';
    threatLabel.classList.remove('active');
    return;
  }
  sandwormCameraShake = 0;
  if (player.moving && attacks.length === 0) {
    // Only new attacks are suppressed while standing still. An attack that
    // already started continues its warning, eruption, damage, and cleanup.
    attackTimer -= dt;
    if (attackTimer <= 0) {
      spawnAttack();
      attackTimer = ATTACK_INTERVAL_MIN + Math.random()
        * (ATTACK_INTERVAL_MAX - ATTACK_INTERVAL_MIN);
    }
  }

  for (let index = attacks.length - 1; index >= 0; index -= 1) {
    const attack = attacks[index];
    attack.age += dt;
    const eruptionEvent = attack.visual.update(attack.age);
    const distance = horizontalDistance(player.position, attack.visual.target);
    if (eruptionEvent === 'eruption') {
      soundscape?.playSandwormBurst({ distance });
    }
    soundscape?.setEruptionDistance(distance);
    if (!attack.struck && attack.age >= WARNING_DURATION) {
      attack.struck = true;
      debris.spawn(attack.visual.target);
      const hit = attackHitsPlayer(player.position, attack.target, ATTACK_RADIUS)
        && attackHasLineOfSight(player.position, attack.visual.target, rockColliders);
      if (hit) {
        damagePlayer(34);
      } else {
        survivedAttacks += 1;
        showMessage('SURVIVED — THE WORM PASSES', 2);
        updateHud();
      }
    }
    sandwormCameraShake = Math.max(
      sandwormCameraShake, sandwormShakeIntensity(attack.age, distance),
    );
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

function updateOrnithopterCamera(dt) {
  // Orbit relative to the aircraft heading so mouse look remains free while
  // the default view stays behind the ornithopter as it turns.
  const cameraYaw = ornithopter.yaw - Math.PI / 2 + ornithopterLookYaw;
  const cameraPitch = ornithopterLookPitch;
  const horizontal = Math.cos(cameraPitch);
  const viewForward = new THREE.Vector3(
    -Math.sin(cameraYaw) * horizontal,
    Math.sin(cameraPitch),
    -Math.cos(cameraYaw) * horizontal,
  );
  const target = ornithopter.cameraTarget();
  const desired = target.clone().addScaledVector(viewForward, -ornithopterCameraDistance);
  desired.y = Math.max(desired.y, heightAt(desired.x, desired.z) + 2);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 4));
  camera.lookAt(target);
  yaw = cameraYaw;
  pitch = cameraPitch;
  return target;
}

function updatePlayer(dt) {
  if (debug.freeFlight) {
    updateFreeFlight(debugCameraPosition, keys, yaw, pitch, dt);
    camera.position.copy(debugCameraPosition);
    camera.rotation.set(pitch, yaw, 0);
    player.moving = false;
    updateHud();
    return;
  }

  const event = ornithopter.update(
    dt, inOrnithopter ? flightControlsFromKeys(keys) : {},
  );
  if (inOrnithopter) {
    player.moving = false;
    player.position.copy(ornithopter.position);
    if (event === 'liftoff') showMessage('LIFTOFF — LANDING GEAR RETRACTING', 2);
    if (event === 'took-off') showMessage('AIRBORNE — W/S THRUST · A/D TURN · SPACE/SHIFT ALTITUDE', 3);
    // `landed` marks the start of power-down, not the end of the sequence.
    // Remain in the cockpit until the vehicle emits `ready` after both the
    // power-down animation and landing audio have completed.
    if (event === 'ready' || exitPending) {
      exitOrnithopter();
      updateHud();
      return;
    }
    const cameraTarget = updateOrnithopterCamera(dt);
    ornithopterAudio?.setDistance?.(camera.position.distanceTo(cameraTarget));
    updateHud();
    return;
  }
  if (event === 'ready'
    && horizontalDistance(player.position, ornithopter.position) <= ORNITHOPTER_ENTER_RADIUS) {
    showMessage('ORNITHOPTER READY — PRESS E TO PILOT', 3);
  }

  const direction = movementDirection(keys, yaw);
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 11 : 6.5;
  const moving = direction.x !== 0 || direction.z !== 0;
  const previousX = player.position.x;
  const previousZ = player.position.z;
  updatePlayerMotion(player, {
    dt,
    direction,
    speed,
    colliders: movementColliders,
    heightAt,
    playArea: PLAY_AREA,
  });
  player.moving = Math.hypot(player.position.x - previousX, player.position.z - previousZ) > 0.002;
  if (moving && player.grounded) walkTime += dt * speed;
  const bob = moving && player.grounded ? Math.sin(walkTime) * 0.045 : 0;
  camera.position.set(player.position.x, player.position.y + 1.7 + bob, player.position.z);
  camera.rotation.x = pitch;
  camera.rotation.y = yaw;
  if (sandwormCameraShake > 0) {
    camera.position.x += Math.sin(ambientTime * 73) * sandwormCameraShake * 0.18;
    camera.position.y += Math.cos(ambientTime * 91) * sandwormCameraShake * 0.12;
    camera.position.z += Math.sin(ambientTime * 67) * sandwormCameraShake * 0.18;
    camera.rotation.z = Math.sin(ambientTime * 60) * sandwormCameraShake * 0.015;
  } else {
    camera.rotation.z = 0;
  }
  updateHud();
}

function updateSoundscape(dt) {
  if (!soundscape) return;
  if (!started || paused) {
    soundscape.stopFootsteps();
    return;
  }
  if (debug.freeFlight) {
    soundscape.stopFootsteps();
    soundscape.updateWind(dt, 0, false);
    return;
  }

  const mode = ornithopter.mode;
  let windTarget = 1;
  let immediateWind = true;
  if (inOrnithopter) {
    if (mode === 'touchdown' && !ornithopter.landingPending) {
      // Fade in throughout the actual touchdown animation. The flight-loop
      // wait remains silent because the aircraft has not started landing yet.
      const duration = ornithopter.actions.touchdown.getClip().duration;
      const progress = clamp(ornithopter.elapsed / duration, 0, 1);
      windTarget = progress * progress * (3 - 2 * progress);
    } else if (mode === 'powerdown' || mode === 'parked') {
      // Touchdown is complete: ambience is back at normal volume even though
      // the cockpit remains locked for power-down and landing audio.
      windTarget = 1;
    } else {
      // Starting and liftoff fade out over two seconds; flying and the pending
      // flight-loop landing wait keep the target at silence.
      windTarget = 0;
      immediateWind = false;
    }
  }
  soundscape.updateWind(dt, windTarget, immediateWind);

  const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
  soundscape.updateFootsteps(
    !inOrnithopter && player.moving && player.grounded,
    running,
  );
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

  const focus = debug.freeFlight ? debugCameraPosition : player.position;
  sandField.position.set(focus.x, heightAt(focus.x, focus.z) - 1.7, focus.z);
  sunLight.position.set(focus.x + SUN_OFFSET.x, focus.y + SUN_OFFSET.y, focus.z + SUN_OFFSET.z);
  sunLight.target.position.set(focus.x, focus.y, focus.z);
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

function updateDebugVisuals() {
  collisionDebug.setVisible(debug.collisions);
  if (!debug.collisions) return;
  // Aircraft colliders are animated, so rebuild only their lightweight line
  // geometry while the overlay is enabled. Static rock and harvester hulls are
  // built once above.
  ornithopter.updateCollider();
  collisionDebug.updateDynamicColliders(ornithopter.colliders);
}

document.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'Space' && !event.repeat) tryJump();
  if (event.code === 'KeyE' && !event.repeat && started && !paused && !debug.freeFlight) {
    if (inOrnithopter) {
      if (ornithopter.requestLanding()) showMessage('TOUCHDOWN — CONTROLS RELEASED', 2);
      else if (ornithopter.mode === 'flying') {
        showMessage(
          ornithopter.altitudeAboveGround() <= LANDING_PROMPT_HEIGHT
            ? 'UNSAFE LANDING — FIND GENTLER GROUND'
            : 'DESCEND CLOSER TO LAND',
          1.5,
        );
      }
    } else {
      enterOrnithopter();
    }
  }
});
document.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('wheel', (event) => {
  if (!inOrnithopter || debug.freeFlight || !started || paused || event.deltaY === 0) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
  ornithopterCameraDistance = adjustOrnithopterCameraDistance(
    ornithopterCameraDistance, event.deltaY * unit,
  );
}, { passive: false });
document.addEventListener('mousemove', (event) => {
  if (!pointerLocked || !started || paused) return;
  if (inOrnithopter && !debug.freeFlight) {
    ornithopterLookYaw -= event.movementX * 0.002;
    ornithopterLookPitch = clamp(
      ornithopterLookPitch - event.movementY * 0.002, -1.15, 1.15,
    );
    return;
  }
  yaw -= event.movementX * 0.002;
  pitch = clamp(pitch - event.movementY * 0.002, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (!started) return;
  paused = !pointerLocked;
  pauseScreen.classList.toggle('hidden', pointerLocked);
  if (paused) keys.clear();
  syncAudio();
});
canvas.addEventListener('click', () => {
  if (started && !pointerLocked) canvas.requestPointerLock?.();
});
freeFlightToggle.addEventListener('change', () => {
  debug.freeFlight = freeFlightToggle.checked;
  if (debug.freeFlight) {
    // Start at the current view, but leave the underlying player and aircraft
    // untouched. Normal updates resume from that state when the toggle ends.
    debugCameraPosition.copy(camera.position);
    showMessage('DEBUG FREE FLIGHT — WASD + MOUSE · SPACE/SHIFT VERTICAL', 4);
    if (started) canvas.requestPointerLock?.();
  } else {
    showMessage('DEBUG FREE FLIGHT OFF', 2);
  }
  updateHud();
});
coordinatesToggle.addEventListener('change', () => {
  debug.coordinates = coordinatesToggle.checked;
  updateHud();
});
collisionsToggle.addEventListener('change', () => {
  debug.collisions = collisionsToggle.checked;
  updateDebugVisuals();
});
screenshotButton.addEventListener('click', () => {
  screenshotRequested = true;
  debugStatus.textContent = 'CAPTURING CLEAN WEBGL VIEW…';
});
startButton.addEventListener('click', startGame);
resumeButton.addEventListener('click', () => canvas.requestPointerLock?.());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  dust.setViewportHeight(renderer.getDrawingBufferSize(new THREE.Vector2()).y);
  composer.setSize(window.innerWidth, window.innerHeight);
});

resetGame();
camera.position.set(player.position.x, player.position.y + 1.7, player.position.z);
camera.rotation.set(pitch, yaw, 0);
loadingLabel.remove();
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  stats.begin();
  const frameStart = performance.now();
  renderer.info.reset();
  const dt = Math.min(clock.getDelta(), 0.05);
  if (started && !paused) {
    updatePlayer(dt);
    updateAttacks(dt);
    updateSoundscape(dt);
    if (!debug.freeFlight) {
      debris.update(dt);
      dust.update(dt);
    }
  }
  updateAmbient(dt);
  updateDebugVisuals();
  composer.render();
  if (screenshotRequested) {
    screenshotRequested = false;
    downloadCanvasScreenshot(canvas, {
      position: camera.position,
      yaw: camera.rotation.y,
      pitch: camera.rotation.x,
    })
      .then((filename) => { debugStatus.textContent = `SAVED ${filename}`; })
      .catch((error) => {
        console.error('Screenshot capture failed.', error);
        debugStatus.textContent = 'SCREENSHOT FAILED — SEE CONSOLE';
      });
  }
  const frameEnd = stats.end();
  cpuFrameTotal += frameEnd - frameStart;
  cpuFrameCount += 1;
  detailedStatsTimer += (frameEnd - detailedStatsPrevious) / 1000;
  detailedStatsPrevious = frameEnd;
  if (detailedStatsTimer >= 1) {
    gpuPanel.update(renderer.info.render.calls, 1000);
    cpuPanel.update(cpuFrameTotal / cpuFrameCount, 50);
    if (ramPanel && performance.memory) {
      ramPanel.update(
        performance.memory.usedJSHeapSize / 1048576,
        performance.memory.jsHeapSizeLimit / 1048576,
      );
    }
    detailedStatsTimer = 0;
    cpuFrameTotal = 0;
    cpuFrameCount = 0;
  }
}
animate();
