import { PLAYER_RADIUS, PLAYER_SPEED, WORLD_SIZE } from "@arenak/shared";

export type Vector2 = { x: number; z: number };
export type Aabb = { x: number; z: number; width: number; depth: number };

export function normalizeInput(moveX: number, moveZ: number): Vector2 {
  const length = Math.hypot(moveX, moveZ);
  return length > 1 ? { x: moveX / length, z: moveZ / length } : { x: moveX, z: moveZ };
}

export function moveWithinArena(position: Vector2, input: Vector2, deltaSeconds: number): Vector2 {
  const direction = normalizeInput(input.x, input.z);
  return {
    x: Math.max(-WORLD_SIZE.width / 2 + PLAYER_RADIUS, Math.min(WORLD_SIZE.width / 2 - PLAYER_RADIUS, position.x + direction.x * PLAYER_SPEED * deltaSeconds)),
    z: Math.max(-WORLD_SIZE.depth / 2 + PLAYER_RADIUS, Math.min(WORLD_SIZE.depth / 2 - PLAYER_RADIUS, position.z + direction.z * PLAYER_SPEED * deltaSeconds)),
  };
}

export function advanceProjectile(position: Vector2, yaw: number, speed: number, deltaSeconds: number): Vector2 {
  return { x: position.x + Math.sin(yaw) * speed * deltaSeconds, z: position.z + Math.cos(yaw) * speed * deltaSeconds };
}

export function circleIntersectsAabb(circle: Vector2, radius: number, box: Aabb): boolean {
  const nearestX = Math.max(box.x - box.width / 2, Math.min(circle.x, box.x + box.width / 2));
  const nearestZ = Math.max(box.z - box.depth / 2, Math.min(circle.z, box.z + box.depth / 2));
  return Math.hypot(circle.x - nearestX, circle.z - nearestZ) <= radius;
}

export function circlesIntersect(a: Vector2, aRadius: number, b: Vector2, bRadius: number): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) <= aRadius + bRadius;
}
