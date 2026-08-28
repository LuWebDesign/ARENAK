export const WORLD_SIZE = { width: 40, depth: 28 } as const;
export const PLAYER_RADIUS = 0.5;
export const PLAYER_SPEED = 6;
export const SERVER_TICK_RATE = 20;

export type PlayerInput = {
  sequence: number;
  moveX: number;
  moveZ: number;
  aimYaw: number;
  fire: boolean;
};

export type PlayerSnapshot = { sessionId: string; nickname: string; x: number; y: number; z: number; rotationY: number; health: number };
export type ConnectionStatus = "connecting" | "connected" | "disconnected";
