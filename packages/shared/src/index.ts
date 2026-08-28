export const WORLD_SIZE = { width: 40, depth: 28 } as const;
export const PLAYER_RADIUS = 0.5;
export const PLAYER_SPEED = 6;
export const SERVER_TICK_RATE = 20;
export const RIFLE = { id: "rifle", damage: 20, fireRate: 5, projectileSpeed: 14, projectileLifetime: 1.2, projectileRadius: 0.12 } as const;
export const WALLS = [
  { x: 0, z: 0, width: 7, depth: 1 },
  { x: 9, z: 5, width: 1, depth: 5 },
  { x: -9, z: -5, width: 1, depth: 5 },
] as const;

export type PlayerInput = { sequence: number; moveX: number; moveZ: number; aimYaw: number; fire: boolean };
export type LifeState = "alive" | "dead" | "respawning";
export type MatchState = "waiting" | "playing" | "finished";
export type MatchSnapshot = { state: MatchState; remainingSeconds: number; winnerId: string | null };
export type PlayerSnapshot = { sessionId: string; nickname: string; x: number; y: number; z: number; rotationY: number; health: number; lifeState: LifeState; kills: number; deaths: number; score: number };
export type ProjectileSnapshot = { id: number; ownerId: string; x: number; y: number; z: number; rotationY: number };
export type ConnectionStatus = "connecting" | "connected" | "disconnected";
