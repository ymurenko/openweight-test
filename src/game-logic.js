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

// Return the highest actual triangle surface below a vertical line. The
// bounds are only a broad phase; they do not define the landing surface.
function rockSurfaceAt(rock, x, z, margin = 0) {
  if (x < rock.minX - margin || x > rock.maxX + margin
    || z < rock.minZ - margin || z > rock.maxZ + margin) return -Infinity;
  // Plain boxes remain supported for callers using the original test API.
  if (!rock.triangles) return rock.maxY;

  let surface = -Infinity;
  const triangles = rock.triangles;
  for (let offset = 0; offset < triangles.length; offset += 9) {
    const ax = triangles[offset];
    const ay = triangles[offset + 1];
    const az = triangles[offset + 2];
    const bx = triangles[offset + 3];
    const by = triangles[offset + 4];
    const bz = triangles[offset + 5];
    const cx = triangles[offset + 6];
    const cy = triangles[offset + 7];
    const cz = triangles[offset + 8];
    const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(denominator) < 1e-8) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denominator;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denominator;
    const w = 1 - u - v;
    if (u < -1e-7 || v < -1e-7 || w < -1e-7) continue;
    surface = Math.max(surface, u * ay + v * by + w * cy);
  }
  return surface;
}

function closestEdge2D(px, pz, ax, az, bx, bz, result) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared < 1e-12 ? 0 : clamp(((px - ax) * dx + (pz - az) * dz) / lengthSquared, 0, 1);
  result.x = ax + dx * t;
  result.z = az + dz * t;
  result.distance = Math.hypot(px - result.x, pz - result.z);
}

function closestTriangleEdge(px, pz, ax, az, bx, bz, cx, cz, result, edge) {
  const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  let inside = false;
  if (Math.abs(denominator) >= 1e-8) {
    const u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / denominator;
    const v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / denominator;
    inside = u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7;
  }

  let bestDistance = Infinity;
  let bestX = px;
  let bestZ = pz;
  closestEdge2D(px, pz, ax, az, bx, bz, edge);
  if (edge.distance < bestDistance) {
    bestDistance = edge.distance;
    bestX = edge.x;
    bestZ = edge.z;
  }
  closestEdge2D(px, pz, bx, bz, cx, cz, edge);
  if (edge.distance < bestDistance) {
    bestDistance = edge.distance;
    bestX = edge.x;
    bestZ = edge.z;
  }
  closestEdge2D(px, pz, cx, cz, ax, az, edge);
  if (edge.distance < bestDistance) {
    bestDistance = edge.distance;
    bestX = edge.x;
    bestZ = edge.z;
  }
  result.x = bestX;
  result.z = bestZ;
  result.distance = bestDistance;
  result.inside = inside;
}

function resolveTriangleRockCollisions(position, x, z, rock, previousOutside = false) {
  const closest = { x: 0, z: 0, distance: 0, inside: false };
  const edge = { x: 0, z: 0, distance: 0 };
  const triangles = rock.triangles;
  for (let offset = 0; offset < triangles.length; offset += 9) {
    const ax = triangles[offset];
    const ay = triangles[offset + 1];
    const az = triangles[offset + 2];
    const bx = triangles[offset + 3];
    const by = triangles[offset + 4];
    const bz = triangles[offset + 5];
    const cx = triangles[offset + 6];
    const cy = triangles[offset + 7];
    const cz = triangles[offset + 8];
    const minY = Math.min(ay, by, cy);
    const maxY = Math.max(ay, by, cy);
    if (position.y + PLAYER_HEIGHT < minY || position.y > maxY) continue;

    closestTriangleEdge(x, z, ax, az, bx, bz, cx, cz, closest, edge);
    if (!closest.inside && closest.distance >= PLAYER_RADIUS) continue;

    // Outside the triangle, push away from its nearest edge. Inside its
    // projection, push through that edge instead of using the rock's AABB.
    let dx = closest.inside ? closest.x - x : x - closest.x;
    let dz = closest.inside ? closest.z - z : z - closest.z;
    if (!closest.inside) {
      // A crossing step can put the candidate on the far side of an edge.
      // Resolve against the side the player actually came from.
      const previousDx = position.x - closest.x;
      const previousDz = position.z - closest.z;
      const candidateDx = x - closest.x;
      const candidateDz = z - closest.z;
      if (previousOutside
        && previousDx * previousDx + previousDz * previousDz > 1e-16
        && candidateDx * previousDx + candidateDz * previousDz <= 0) {
        dx = previousDx;
        dz = previousDz;
      }
    }
    let length = Math.hypot(dx, dz);
    if (length < 1e-8) {
      // Use the triangle normal when the player is exactly on an edge.
      const abx = bx - ax;
      const aby = by - ay;
      const abz = bz - az;
      const acx = cx - ax;
      const acy = cy - ay;
      const acz = cz - az;
      dx = aby * acz - abz * acy;
      dz = abx * acy - aby * acx;
      const centerX = (ax + bx + cx) / 3;
      const centerZ = (az + bz + cz) / 3;
      if (dx * (x - centerX) + dz * (z - centerZ) < 0) {
        dx = -dx;
        dz = -dz;
      }
      length = Math.hypot(dx, dz);
    }
    if (length > 1e-8) {
      x = closest.x + (dx / length) * PLAYER_RADIUS;
      z = closest.z + (dz / length) * PLAYER_RADIUS;
      continue;
    }

    // Degenerate vertical triangles have no horizontal normal. This fallback
    // is only for a center exactly on such an edge, not for normal rock bounds.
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
  return { x, z };
}

function resolveRockCollisions(position, x, z, colliders) {
  // Two passes also separate the player when two rock surfaces overlap.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const rock of colliders) {
      if (!overlapsRockVertical(position, rock)) continue;
      if (x < rock.minX - PLAYER_RADIUS || x > rock.maxX + PLAYER_RADIUS
        || z < rock.minZ - PLAYER_RADIUS || z > rock.maxZ + PLAYER_RADIUS) continue;

      // A player at or above the real surface can move onto or over the rock;
      // this prevents side collision from stopping a landing prematurely.
      const currentSurface = rockSurfaceAt(rock, position.x, position.z);
      const candidateSurface = rockSurfaceAt(rock, x, z);
      if ((currentSurface !== -Infinity && position.y >= currentSurface - ROCK_TOP_TOLERANCE)
        || (candidateSurface !== -Infinity && position.y >= candidateSurface - ROCK_TOP_TOLERANCE)) continue;

      // Closed landmarks can be entered from inside. Escape that case through
      // the nearest face; open triangle rocks keep their precise empty-corner
      // behavior and use the triangle resolver for all other entries.
      const insideSolid = Boolean(rock.solid) && currentSurface !== -Infinity;

      if (!rock.triangles || insideSolid) {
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
        const left = x - rock.minX;
        const right = rock.maxX - x;
        const back = z - rock.minZ;
        const front = rock.maxZ - z;
        const nearest = Math.min(left, right, back, front);
        if (nearest === left) x = rock.minX - PLAYER_RADIUS;
        else if (nearest === right) x = rock.maxX + PLAYER_RADIUS;
        else if (nearest === back) z = rock.minZ - PLAYER_RADIUS;
        else z = rock.maxZ + PLAYER_RADIUS;
        continue;
      }

      const resolved = resolveTriangleRockCollisions(
        position, x, z, rock, currentSurface === -Infinity,
      );
      x = resolved.x;
      z = resolved.z;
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
    const surface = rockSurfaceAt(rock, x, z, margin);
    if (surface === -Infinity || previousY < surface - GROUND_TOLERANCE) continue;
    support = Math.max(support, surface);
  }
  return support;
}

function resolveHorizontalMovement(position, targetX, targetZ, colliders, playArea) {
  const distance = Math.hypot(targetX - position.x, targetZ - position.z);
  // Keep each collision query near the previous position. This prevents a
  // large frame step from crossing a triangle before it can be resolved,
  // without using rectangular bounds as a fallback for actual rock geometry.
  const steps = Math.max(1, Math.ceil(distance / (PLAYER_RADIUS * 0.5)));
  const stepX = (targetX - position.x) / steps;
  const stepZ = (targetZ - position.z) / steps;
  let x = position.x;
  let z = position.z;
  for (let step = 0; step < steps; step += 1) {
    const nextX = clamp(x + stepX, -playArea, playArea);
    const nextZ = clamp(z + stepZ, -playArea, playArea);
    const previous = { x, y: position.y, z };
    const resolved = resolveRockCollisions(previous, nextX, nextZ, colliders);
    x = clamp(resolved.x, -playArea, playArea);
    z = clamp(resolved.z, -playArea, playArea);
  }
  return { x, z };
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
  const targetX = clamp(position.x + direction.x * speed * dt, -playArea, playArea);
  const targetZ = clamp(position.z + direction.z * speed * dt, -playArea, playArea);
  const { x, z } = resolveHorizontalMovement(position, targetX, targetZ, colliders, playArea);

  if (wasGrounded) player.verticalVelocity = 0;
  else player.verticalVelocity -= GRAVITY * dt;

  const previousY = position.y;
  let nextY = previousY + player.verticalVelocity * dt;
  let support = heightAt(x, z);
  if (player.verticalVelocity <= 0) {
    support = Math.max(support, rockSupport(colliders, x, z, previousY));
  }

  let grounded = false;
  if (nextY <= support
    || (player.verticalVelocity <= 0 && wasGrounded && support >= previousY - GROUND_TOLERANCE)) {
    // Resolve support in both jump directions. Horizontal motion can enter a
    // dune while airborne, leaving the feet below its visible surface.
    nextY = support;
    player.verticalVelocity = 0;
    grounded = true;
  }

  position.x = x;
  position.y = nextY;
  position.z = z;
  player.grounded = grounded;
}
