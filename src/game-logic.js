export const PLAYER_RADIUS = 0.42;
export const PLAYER_HEIGHT = 1.7;
export const JUMP_SPEED = 10;
export const GRAVITY = 18;

const GROUND_TOLERANCE = 0.18;
const ROCK_TOP_TOLERANCE = 0.12;

export function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function movementDirection(keys, yaw) {
  const forward = Number(keys.has('KeyW') || keys.has('ArrowUp'))
    - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const right = Number(keys.has('KeyD') || keys.has('ArrowRight'))
    - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const length = Math.hypot(forward, right);
  if (length === 0) return { x: 0, z: 0 };

  const sine = Math.sin(yaw);
  const cosine = Math.cos(yaw);
  return {
    x: (-forward * sine + right * cosine) / length || 0,
    z: (-forward * cosine - right * sine) / length || 0,
  };
}

export function horizontalDistance(first, second) {
  return Math.hypot(first.x - second.x, first.z - second.z);
}

export function attackHitsPlayer(playerPosition, targetPosition, radius) {
  return horizontalDistance(playerPosition, targetPosition) <= radius;
}

export function jumpPlayer(player) {
  if (!player.grounded) return false;
  player.verticalVelocity = JUMP_SPEED;
  player.grounded = false;
  return true;
}

function overlapsRockVertical(position, rock) {
  return position.y + PLAYER_HEIGHT > rock.minY
    && position.y < rock.maxY - ROCK_TOP_TOLERANCE;
}

function resolveRockCollisions(position, x, z, colliders) {
  // Two passes also separate the player when two rock bounds overlap.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const rock of colliders) {
      if (!overlapsRockVertical(position, rock)) continue;
      const closestX = clamp(x, rock.minX, rock.maxX);
      const closestZ = clamp(z, rock.minZ, rock.maxZ);
      const dx = x - closestX;
      const dz = z - closestZ;
      const distance = Math.hypot(dx, dz);
      if (distance >= PLAYER_RADIUS) continue;

      if (distance > 1e-8) {
        x = closestX + (dx / distance) * PLAYER_RADIUS;
        z = closestZ + (dz / distance) * PLAYER_RADIUS;
        continue;
      }

      // If the center is inside the bounds, push out through the nearest face.
      const left = x - rock.minX;
      const right = rock.maxX - x;
      const back = z - rock.minZ;
      const front = rock.maxZ - z;
      const nearest = Math.min(left, right, back, front);
      if (nearest === left) x = rock.minX - PLAYER_RADIUS;
      else if (nearest === right) x = rock.maxX + PLAYER_RADIUS;
      else if (nearest === back) z = rock.minZ - PLAYER_RADIUS;
      else z = rock.maxZ + PLAYER_RADIUS;
    }
  }
  return { x, z };
}

function rockSupport(colliders, x, z, previousY) {
  let support = -Infinity;
  const margin = PLAYER_RADIUS * 0.35;
  for (const rock of colliders) {
    if (x < rock.minX - margin || x > rock.maxX + margin
      || z < rock.minZ - margin || z > rock.maxZ + margin) continue;
    if (previousY < rock.maxY - GROUND_TOLERANCE) continue;
    support = Math.max(support, rock.maxY);
  }
  return support;
}

export function updatePlayerMotion(player, {
  dt,
  direction,
  speed,
  colliders,
  heightAt,
  playArea = Infinity,
}) {
  const position = player.position;
  const wasGrounded = player.grounded;
  let x = clamp(position.x + direction.x * speed * dt, -playArea, playArea);
  let z = clamp(position.z + direction.z * speed * dt, -playArea, playArea);
  const resolved = resolveRockCollisions(position, x, z, colliders);
  x = clamp(resolved.x, -playArea, playArea);
  z = clamp(resolved.z, -playArea, playArea);

  if (wasGrounded) player.verticalVelocity = 0;
  else player.verticalVelocity -= GRAVITY * dt;

  const previousY = position.y;
  let nextY = previousY + player.verticalVelocity * dt;
  let support = heightAt(x, z);
  if (player.verticalVelocity <= 0) {
    support = Math.max(support, rockSupport(colliders, x, z, previousY));
  }

  let grounded = false;
  if (player.verticalVelocity <= 0) {
    if (wasGrounded && support >= previousY - GROUND_TOLERANCE) {
      // Follow rising sand and remain supported while walking across a rock top.
      nextY = support;
      player.verticalVelocity = 0;
      grounded = true;
    } else if (nextY <= support && previousY >= support - GROUND_TOLERANCE) {
      nextY = support;
      player.verticalVelocity = 0;
      grounded = true;
    }
  }

  position.x = x;
  position.y = nextY;
  position.z = z;
  player.grounded = grounded;
}
