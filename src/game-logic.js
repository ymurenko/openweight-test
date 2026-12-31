export const PLAYER_RADIUS = 0.42;
export const PLAYER_HEIGHT = 1.7;
// Increase the original jump height by 10% without changing gravity. Since
// height is proportional to velocity squared, the velocity factor is sqrt(1.1).
export const JUMP_SPEED = 10 * Math.sqrt(1.1);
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

export function attackHitsPlayer(playerPosition, targetPosition, radius, moving = true) {
  // A stationary walker is outside the attack's damage check. The dust warning
  // still plays, but standing still is always a safe way to avoid a strike.
  return moving && horizontalDistance(playerPosition, targetPosition) <= radius;
}

const SEGMENT_EPSILON = 1e-7;

function segmentIntersectsBox(start, end, box) {
  let minimum = 0;
  let maximum = 1;
  for (const axis of ['x', 'y', 'z']) {
    const min = axis === 'x' ? box.minX : axis === 'y' ? box.minY : box.minZ;
    const max = axis === 'x' ? box.maxX : axis === 'y' ? box.maxY : box.maxZ;
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 1e-12) {
      if (start[axis] < min || start[axis] > max) return false;
      continue;
    }
    let near = (min - start[axis]) / delta;
    let far = (max - start[axis]) / delta;
    if (near > far) [near, far] = [far, near];
    minimum = Math.max(minimum, near);
    maximum = Math.min(maximum, far);
    if (minimum > maximum) return false;
  }
  return maximum > SEGMENT_EPSILON && minimum < 1 - SEGMENT_EPSILON;
}

function segmentIntersectsTriangle(start, end, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const direction = { x: end.x - start.x, y: end.y - start.y, z: end.z - start.z };
  const edge1 = { x: bx - ax, y: by - ay, z: bz - az };
  const edge2 = { x: cx - ax, y: cy - ay, z: cz - az };
  const p = {
    x: direction.y * edge2.z - direction.z * edge2.y,
    y: direction.z * edge2.x - direction.x * edge2.z,
    z: direction.x * edge2.y - direction.y * edge2.x,
  };
  const determinant = edge1.x * p.x + edge1.y * p.y + edge1.z * p.z;
  if (Math.abs(determinant) < 1e-10) return false;
  const inverse = 1 / determinant;
  const offset = { x: start.x - ax, y: start.y - ay, z: start.z - az };
  const u = (offset.x * p.x + offset.y * p.y + offset.z * p.z) * inverse;
  if (u < -SEGMENT_EPSILON || u > 1 + SEGMENT_EPSILON) return false;
  const q = {
    x: offset.y * edge1.z - offset.z * edge1.y,
    y: offset.z * edge1.x - offset.x * edge1.z,
    z: offset.x * edge1.y - offset.y * edge1.x,
  };
  const v = (direction.x * q.x + direction.y * q.y + direction.z * q.z) * inverse;
  if (v < -SEGMENT_EPSILON || u + v > 1 + SEGMENT_EPSILON) return false;
  const distance = (edge2.x * q.x + edge2.y * q.y + edge2.z * q.z) * inverse;
  return distance > SEGMENT_EPSILON && distance < 1 - SEGMENT_EPSILON;
}

function segmentHitsCollider(start, end, rock) {
  if (!segmentIntersectsBox(start, end, rock)) return false;
  if (!rock.triangles) return true;
  const triangles = rock.triangles;
  for (let offset = 0; offset < triangles.length; offset += 9) {
    if (segmentIntersectsTriangle(
      start, end,
      triangles[offset], triangles[offset + 1], triangles[offset + 2],
      triangles[offset + 3], triangles[offset + 4], triangles[offset + 5],
      triangles[offset + 6], triangles[offset + 7], triangles[offset + 8],
    )) return true;
  }
  return false;
}

export function attackHasLineOfSight(playerPosition, targetPosition, colliders = []) {
  const start = {
    x: targetPosition.x,
    y: targetPosition.y ?? 0,
    z: targetPosition.z,
  };
  const end = {
    x: playerPosition.x,
    y: (playerPosition.y ?? 0) + PLAYER_HEIGHT * 0.5,
    z: playerPosition.z,
  };
  return !colliders.some((rock) => segmentHitsCollider(start, end, rock));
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

// Expose the same triangle-accurate surface query to other vehicles. Keeping
// this here prevents the ornithopter from treating a rock's rectangular bounds
// as an invisible flat landing platform.
export function colliderSurfaceAt(collider, x, z, margin = 0) {
  return rockSurfaceAt(collider, x, z, margin);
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

function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if ((a.z > z) !== (b.z > z)
      && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function closestPolygonEdge(x, z, polygon, result, edge) {
  let bestDistance = Infinity;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[previous];
    const b = polygon[index];
    closestEdge2D(x, z, a.x, a.z, b.x, b.z, edge);
    if (edge.distance < bestDistance) {
      bestDistance = edge.distance;
      result.x = edge.x;
      result.z = edge.z;
    }
  }
  result.distance = bestDistance;
  result.inside = pointInPolygon(x, z, polygon);
}

function resolveSolidPolygonCollision(position, x, z, rock) {
  const polygon = rock.solidPolygon;
  const closest = { x: 0, z: 0, distance: 0, inside: false };
  const edge = { x: 0, z: 0, distance: 0 };
  closestPolygonEdge(x, z, polygon, closest, edge);
  if (!closest.inside && closest.distance >= PLAYER_RADIUS) return { x, z };

  let dx = closest.inside ? closest.x - x : x - closest.x;
  let dz = closest.inside ? closest.z - z : z - closest.z;
  if (!pointInPolygon(position.x, position.z, polygon)) {
    const previousDx = position.x - closest.x;
    const previousDz = position.z - closest.z;
    const candidateDx = x - closest.x;
    const candidateDz = z - closest.z;
    if (previousDx * previousDx + previousDz * previousDz > 1e-16
      && candidateDx * previousDx + candidateDz * previousDz <= 0) {
      dx = previousDx;
      dz = previousDz;
    }
  }
  let length = Math.hypot(dx, dz);
  if (length < 1e-8) {
    const center = polygon.reduce((sum, point) => ({ x: sum.x + point.x, z: sum.z + point.z }), { x: 0, z: 0 });
    dx = closest.x - center.x / polygon.length;
    dz = closest.z - center.z / polygon.length;
    length = Math.hypot(dx, dz);
  }
  if (length < 1e-8) return { x, z };
  return {
    x: closest.x + (dx / length) * PLAYER_RADIUS,
    z: closest.z + (dz / length) * PLAYER_RADIUS,
  };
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
      let candidateSurface = rockSurfaceAt(rock, x, z);
      if (rock.solid && rock.solidPolygon && candidateSurface === -Infinity) {
        // Just outside a closed hull there may be no triangle under the
        // candidate point, even though the next step enters its roof. Sample
        // slightly ahead so a player above that roof can cross the edge.
        const dx = x - position.x;
        const dz = z - position.z;
        const distance = Math.hypot(dx, dz);
        if (distance > 1e-8) {
          candidateSurface = rockSurfaceAt(
            rock,
            x + (dx / distance) * PLAYER_RADIUS,
            z + (dz / distance) * PLAYER_RADIUS,
          );
        }
      }
      if ((currentSurface !== -Infinity && position.y >= currentSurface - ROCK_TOP_TOLERANCE)
        || (candidateSurface !== -Infinity && position.y >= candidateSurface - ROCK_TOP_TOLERANCE)) continue;

      // A closed hull's convex outline remains reliable even when its visual
      // pose is tilted. Open triangle rocks keep their empty-corner behavior.
      if (rock.solid && rock.solidPolygon) {
        const resolved = resolveSolidPolygonCollision(position, x, z, rock);
        x = resolved.x;
        z = resolved.z;
        continue;
      }

      if (!rock.triangles) {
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

export function findSafePlayerExit({
  origin,
  forward,
  colliders,
  heightAt,
  playArea = Infinity,
  distance = 21.5,
}) {
  const length = Math.hypot(forward.x, forward.z) || 1;
  const back = { x: -forward.x / length, z: -forward.z / length };
  const angles = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2,
    -Math.PI / 2, Math.PI, Math.PI * 0.75, -Math.PI * 0.75];
  for (const offset of [0, 6, 12, 20, 32, 48, 64, 80, 96, 128]) {
    for (const angle of angles) {
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const direction = {
        x: back.x * cosine - back.z * sine,
        z: back.x * sine + back.z * cosine,
      };
      const x = origin.x + direction.x * (distance + offset);
      const z = origin.z + direction.z * (distance + offset);
      const y = heightAt(x, z);
      if (!Number.isFinite(y)) continue;
      const player = {
        position: { x, y, z },
        verticalVelocity: 0,
        grounded: true,
      };
      updatePlayerMotion(player, {
        dt: 0,
        direction: { x: 0, z: 0 },
        speed: 0,
        colliders,
        heightAt,
        playArea,
      });
      const correction = Math.hypot(player.position.x - x, player.position.z - z);
      const verticalChange = Math.abs(player.position.y - y);
      if (player.grounded && correction < 0.05 && verticalChange < 0.75
        && Number.isFinite(player.position.x)
        && Number.isFinite(player.position.y)
        && Number.isFinite(player.position.z)) {
        return player.position;
      }
    }
  }
  // Do not teleport into an obstructed fallback pose. The caller can keep the
  // player in the cockpit and retry after the aircraft has powered down.
  return null;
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
