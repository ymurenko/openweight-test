import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attackHasLineOfSight,
  attackHitsPlayer,
  clamp,
  findSafePlayerExit,
  horizontalDistance,
  JUMP_SPEED,
  jumpPlayer,
  movementDirection,
  updatePlayerMotion,
} from '../src/game-logic.js';

function makeTriangleRock() {
  return {
    minX: 1,
    maxX: 3,
    minY: 1,
    maxY: 1,
    minZ: -1,
    maxZ: 1,
    // A single horizontal triangle inside a much larger rectangular bounds.
    triangles: [1, 1, -1, 3, 1, -1, 1, 1, 1],
  };
}

test('movement is relative to the view direction', () => {
  assert.deepEqual(movementDirection(new Set(['KeyW']), 0), { x: 0, z: -1 });
  assert.deepEqual(movementDirection(new Set(['KeyD']), 0), { x: 1, z: 0 });
  const diagonal = movementDirection(new Set(['KeyW', 'KeyD']), 0);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-10);
});

test('movement stops when no direction keys are pressed', () => {
  assert.deepEqual(movementDirection(new Set(), 1.2), { x: 0, z: 0 });
});

test('attack collision uses horizontal distance', () => {
  const player = { x: 0, z: 0 };
  const target = { x: 3, z: 4 };
  assert.equal(horizontalDistance(player, target), 5);
  assert.equal(attackHitsPlayer(player, target, 5), true);
  assert.equal(attackHitsPlayer(player, target, 4.9), false);
  const stationaryPlayer = { ...player, moving: false };
  assert.equal(attackHitsPlayer(stationaryPlayer, target, 5), true,
    'an attack already in progress still hits a stationary walker');
});

test('player exit placement searches around blocking aircraft geometry', () => {
  const rock = { minX: -25, maxX: -15, minY: 0, maxY: 3, minZ: -2, maxZ: 2 };
  const exit = findSafePlayerExit({
    origin: { x: 0, y: 0, z: 0 },
    forward: { x: 1, z: 0 },
    colliders: [rock],
    heightAt: () => 0,
    playArea: 100,
  });
  assert.ok(!(exit.x > rock.minX && exit.x < rock.maxX
    && exit.z > rock.minZ && exit.z < rock.maxZ), 'the exit is not inside the obstacle');
  assert.ok(Math.hypot(exit.x, exit.z) >= 21.5);
});

test('player exit placement refuses an obstructed fallback', () => {
  const enclosure = {
    minX: -10000, maxX: 10000, minY: -1, maxY: 10, minZ: -10000, maxZ: 10000,
  };
  const exit = findSafePlayerExit({
    origin: { x: 0, y: 0, z: 0 },
    forward: { x: 1, z: 0 },
    colliders: [enclosure],
    heightAt: () => 0,
    playArea: 100,
  });
  assert.equal(exit, null, 'no unsafe position is returned when every candidate is blocked');
});

test('sandworm attacks require line of sight through solid cover', () => {
  const rock = { minX: -1, maxX: 1, minY: 0, maxY: 2, minZ: -1, maxZ: 1 };
  const target = { x: -3, y: 0, z: 0 };
  const player = { x: 3, y: 0, z: 0 };
  assert.equal(attackHasLineOfSight(player, target, [rock]), false);
  assert.equal(attackHasLineOfSight(player, target, []), true);
  assert.equal(attackHasLineOfSight({ ...player, y: 10 }, target, [rock]), true);
});

test('sandworm line of sight follows triangles instead of rectangular bounds', () => {
  const rock = {
    minX: 0,
    maxX: 2,
    minY: 0,
    maxY: 2,
    minZ: 0,
    maxZ: 0,
    triangles: [0, 0, 0, 2, 0, 0, 0, 2, 0],
  };
  const target = { x: 1, y: 0, z: -2 };
  assert.equal(attackHasLineOfSight({ x: 1, y: 0, z: 2 }, target, [rock]), false);
  assert.equal(attackHasLineOfSight({ x: 1.8, y: 0, z: 2 }, { ...target, x: 1.8 }, [rock]), true);
});

test('clamp keeps the player inside the play area', () => {
  assert.equal(clamp(-120, -102, 102), -102);
  assert.equal(clamp(120, -102, 102), 102);
  assert.equal(clamp(12, -102, 102), 12);
});

test('terrain collision lands a falling player on the sand', () => {
  const player = { position: { x: 0, y: 1, z: 0 }, verticalVelocity: -10, grounded: false };
  updatePlayerMotion(player, {
    dt: 0.1,
    direction: { x: 0, z: 0 },
    speed: 0,
    colliders: [],
    heightAt: () => 0,
  });
  assert.equal(player.position.y, 0);
  assert.equal(player.verticalVelocity, 0);
  assert.equal(player.grounded, true);
});

test('airborne movement onto rising sand cannot clip through', () => {
  for (const verticalVelocity of [-1, 5]) {
    const player = { position: { x: 0, y: 1, z: 0 }, verticalVelocity, grounded: false };
    updatePlayerMotion(player, {
      dt: 0.1,
      direction: { x: 1, z: 0 },
      speed: 10,
      colliders: [],
      heightAt: (x) => (x > 0.5 ? 2 : 0),
    });
    assert.equal(player.position.y, 2);
    assert.equal(player.verticalVelocity, 0);
    assert.equal(player.grounded, true);
  }
});

test('jumping adds ten percent to the original height and remains in bounds', () => {
  // With unchanged gravity, jump height is proportional to velocity squared.
  assert.ok(Math.abs((JUMP_SPEED ** 2) / (10 ** 2) - 1.1) < 1e-12);
  const player = { position: { x: 9, y: 0, z: 0 }, verticalVelocity: 0, grounded: true };
  assert.equal(jumpPlayer(player), true);
  for (let frame = 0; frame < 180; frame += 1) {
    updatePlayerMotion(player, {
      dt: 1 / 60,
      direction: { x: 1, z: 0 },
      speed: 20,
      colliders: [],
      heightAt: () => 0,
      playArea: 10,
    });
    assert.ok(player.position.x <= 10);
  }
  assert.equal(player.position.y, 0);
  assert.equal(player.grounded, true);
});

test('rock collision blocks horizontal movement', () => {
  const player = { position: { x: 0, y: 0, z: 0 }, verticalVelocity: 0, grounded: true };
  const rock = { minX: 1, maxX: 3, minY: 0, maxY: 1, minZ: -1, maxZ: 1 };
  updatePlayerMotion(player, {
    dt: 0.1,
    direction: { x: 1, z: 0 },
    speed: 10,
    colliders: [rock],
    heightAt: () => 0,
  });
  assert.ok(player.position.x < rock.minX);
  assert.equal(player.position.y, 0);
});

test('rock side collision ignores empty corners of rectangular bounds', () => {
  const player = { position: { x: 2.8, y: 0, z: 0.8 }, verticalVelocity: 0, grounded: true };
  updatePlayerMotion(player, {
    dt: 0.1,
    direction: { x: 0, z: 0 },
    speed: 0,
    colliders: [makeTriangleRock()],
    heightAt: () => 0,
  });
  assert.equal(player.position.x, 2.8);
  assert.equal(player.position.z, 0.8);
});

test('rock landing follows triangles instead of rectangular bounds', () => {
  const rock = makeTriangleRock();
  const landingPlayer = { position: { x: 1.2, y: 2, z: -0.2 }, verticalVelocity: -10, grounded: false };
  updatePlayerMotion(landingPlayer, {
    dt: 0.1,
    direction: { x: 0, z: 0 },
    speed: 0,
    colliders: [rock],
    heightAt: () => 0,
  });
  assert.equal(landingPlayer.position.y, 1);
  assert.equal(landingPlayer.grounded, true);

  const emptyCornerPlayer = { position: { x: 2.8, y: 1.1, z: 0.8 }, verticalVelocity: -1, grounded: false };
  updatePlayerMotion(emptyCornerPlayer, {
    dt: 0.1,
    direction: { x: 0, z: 0 },
    speed: 0,
    colliders: [rock],
    heightAt: () => 0,
  });
  assert.ok(emptyCornerPlayer.position.y < 1);
  assert.equal(emptyCornerPlayer.grounded, false);
});

test('jump can land on a rock but cannot be repeated in midair', () => {
  const player = { position: { x: 0, y: 0, z: 0 }, verticalVelocity: 0, grounded: true };
  const rock = { minX: 1, maxX: 3, minY: 0, maxY: 1, minZ: -1, maxZ: 1 };
  assert.equal(jumpPlayer(player), true);
  assert.equal(jumpPlayer(player), false);
  let landed = false;
  for (let frame = 0; frame < 180; frame += 1) {
    const direction = player.position.x < 1.5 ? { x: 1, z: 0 } : { x: 0, z: 0 };
    updatePlayerMotion(player, {
      dt: 1 / 60,
      direction,
      speed: 4,
      colliders: [rock],
      heightAt: () => 0,
    });
    if (player.grounded && player.position.y >= 0.99) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(player.position.y, 1);
  assert.equal(player.verticalVelocity, 0);
});
