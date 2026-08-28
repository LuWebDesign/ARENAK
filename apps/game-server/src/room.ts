import colyseus from "colyseus";
import type { Client } from "colyseus";
const { Room } = colyseus;
import { MapSchema, Schema, type } from "@colyseus/schema";
import { moveWithinArena, type Vector2 } from "@arenak/game-core";
import { type PlayerInput, type PlayerSnapshot } from "@arenak/shared";

export class PlayerState extends Schema {
  @type("string") sessionId = "";
  @type("string") nickname = "";
  @type("number") x = 0;
  @type("number") y = 0.75;
  @type("number") z = 0;
  @type("number") rotationY = 0;
  @type("number") health = 100;
}

export class GameState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
}

const spawns: Vector2[] = [{ x: -12, z: -8 }, { x: 12, z: 8 }, { x: -12, z: 8 }, { x: 12, z: -8 }];

export class GameRoom extends Room<GameState> {
  maxClients = 4;
  private inputs = new Map<string, PlayerInput>();

  onCreate() {
    this.setState(new GameState());
    this.onMessage("input", (client, rawInput: unknown) => {
      if (this.isValidInput(rawInput)) this.inputs.set(client.sessionId, rawInput);
    });
    this.setSimulationInterval((deltaTime) => this.update(Math.min(deltaTime / 1000, 0.1)), 1000 / 20);
    console.info(`[room] created ${this.roomId}`);
  }

  onJoin(client: Client, options: { nickname?: string }) {
    const player = new PlayerState();
    const spawn = spawns[this.state.players.size % spawns.length];
    player.sessionId = client.sessionId;
    player.nickname = typeof options?.nickname === "string" && options.nickname.trim() ? options.nickname.trim().slice(0, 20) : "Guest";
    player.x = spawn.x; player.z = spawn.z;
    this.state.players.set(client.sessionId, player);
    this.broadcastPlayers();
    console.info(`[room] ${client.sessionId} joined ${this.roomId}`);
  }

  onLeave(client: Client) {
    this.inputs.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.broadcastPlayers();
    console.info(`[room] ${client.sessionId} left ${this.roomId}`);
  }

  private update(deltaSeconds: number) {
    this.state.players.forEach((player) => {
      const input = this.inputs.get(player.sessionId);
      if (!input) return;
      const next = moveWithinArena({ x: player.x, z: player.z }, { x: input.moveX, z: input.moveZ }, deltaSeconds);
      player.x = next.x; player.z = next.z; player.rotationY = input.aimYaw;
    });
    this.broadcastPlayers();
  }

  private broadcastPlayers() {
    const snapshots: PlayerSnapshot[] = Array.from(this.state.players.values()).map((player) => ({
      sessionId: player.sessionId, nickname: player.nickname, x: player.x, y: player.y, z: player.z, rotationY: player.rotationY, health: player.health,
    }));
    this.broadcast("players", snapshots);
  }

  private isValidInput(value: unknown): value is PlayerInput {
    if (!value || typeof value !== "object") return false;
    const input = value as Record<string, unknown>;
    return Number.isInteger(input.sequence) && Number.isFinite(input.moveX) && Number.isFinite(input.moveZ)
      && Number.isFinite(input.aimYaw) && typeof input.fire === "boolean"
      && Math.abs(input.moveX as number) <= 1 && Math.abs(input.moveZ as number) <= 1;
  }
}
