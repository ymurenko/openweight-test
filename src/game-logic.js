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

export function attackHitsPlayer(playerPosition, targetPosition, radius, invulnerable = false) {
  return !invulnerable && horizontalDistance(playerPosition, targetPosition) <= radius;
}
