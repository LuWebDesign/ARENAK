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
