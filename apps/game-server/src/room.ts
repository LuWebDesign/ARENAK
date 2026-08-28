import colyseus from "colyseus";
import type { Client } from "colyseus";
const { Room } = colyseus;
import { MapSchema, Schema, type } from "@colyseus/schema";
import { advanceProjectile, circleIntersectsAabb, circlesIntersect, moveWithinArena, type Vector2 } from "@arenak/game-core";
import { PLAYER_RADIUS, RIFLE, WALLS, WORLD_SIZE, type LifeState, type MatchState, type PlayerInput, type PlayerSnapshot, type ProjectileSnapshot } from "@arenak/shared";

export class PlayerState extends Schema {
  @type("string") sessionId = ""; @type("string") nickname = "";
  @type("number") x = 0; @type("number") y = 0.75; @type("number") z = 0; @type("number") rotationY = 0;
  @type("number") health = 100; @type("string") lifeState: LifeState = "alive";
  @type("number") kills = 0; @type("number") deaths = 0; @type("number") score = 0;
}

export class GameState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type("string") matchState: MatchState = "waiting";
  @type("number") remainingSeconds = 180;
  @type("string") winnerId = "";
}

const spawns: Vector2[] = [{ x: -12, z: -8 }, { x: 12, z: 8 }, { x: -12, z: 8 }, { x: 12, z: -8 }];

export class GameRoom extends Room<GameState> {
  maxClients = 4;
  private inputs = new Map<string, PlayerInput>();
  private projectiles = new Map<number, ProjectileSnapshot & { remaining: number }>();
  private fireCooldowns = new Map<string, number>(); private nextProjectileId = 1; private respawnTimers = new Map<string, number>();

  onCreate() {
    this.setState(new GameState());
    this.onMessage("input", (client, rawInput: unknown) => { if (this.isValidInput(rawInput)) this.inputs.set(client.sessionId, rawInput); });
    this.onMessage("restart", () => this.restartMatch());
    this.setSimulationInterval((deltaTime) => this.update(Math.min(deltaTime / 1000, 0.1)), 1000 / 20);
    console.info(`[room] created ${this.roomId}`);
  }
  onJoin(client: Client, options: { nickname?: string }) {
    const player = new PlayerState(); const spawn = spawns[this.state.players.size % spawns.length];
    player.sessionId = client.sessionId; player.nickname = typeof options?.nickname === "string" && options.nickname.trim() ? options.nickname.trim().slice(0, 20) : "Guest";
    player.x = spawn.x; player.z = spawn.z; this.state.players.set(client.sessionId, player);
    if (this.state.players.size >= 2 && this.state.matchState === "waiting") { this.state.matchState = "playing"; this.state.remainingSeconds = 180; this.broadcast("matchStarted", {}); }
    this.broadcastPlayers(); console.info(`[room] ${client.sessionId} joined ${this.roomId}`);
  }
  onLeave(client: Client) {
    this.inputs.delete(client.sessionId); this.fireCooldowns.delete(client.sessionId); this.respawnTimers.delete(client.sessionId); this.state.players.delete(client.sessionId);
    for (const [id, projectile] of this.projectiles) if (projectile.ownerId === client.sessionId) this.projectiles.delete(id);
    this.broadcastPlayers(); console.info(`[room] ${client.sessionId} left ${this.roomId}`);
  }

  private update(deltaSeconds: number) {
    if (this.state.matchState !== "playing") { this.broadcast("match", { state: this.state.matchState, remainingSeconds: this.state.remainingSeconds, winnerId: this.state.winnerId }); return; }
    this.state.remainingSeconds = Math.max(0, this.state.remainingSeconds - deltaSeconds);
    if (this.state.remainingSeconds === 0) {
      this.state.matchState = "finished";
      const winner = Array.from(this.state.players.values()).sort((a, b) => b.kills - a.kills)[0]; this.state.winnerId = winner?.sessionId ?? "";
      this.broadcast("matchEnded", { winnerId: this.state.winnerId }); console.info(`[room] match ended ${this.roomId}`); return;
    }
    this.state.players.forEach((player) => {
      if (player.lifeState !== "alive") return;
      const input = this.inputs.get(player.sessionId); if (!input) return;
      const next = moveWithinArena({ x: player.x, z: player.z }, { x: input.moveX, z: input.moveZ }, deltaSeconds);
      if (!WALLS.some((wall) => circleIntersectsAabb(next, PLAYER_RADIUS, wall))) { player.x = next.x; player.z = next.z; }
      player.rotationY = input.aimYaw;
      const cooldown = Math.max(0, (this.fireCooldowns.get(player.sessionId) ?? 0) - deltaSeconds); this.fireCooldowns.set(player.sessionId, cooldown);
      if (input.fire && cooldown === 0) { this.projectiles.set(this.nextProjectileId, { id: this.nextProjectileId++, ownerId: player.sessionId, x: player.x, y: 0.75, z: player.z, rotationY: input.aimYaw, remaining: RIFLE.projectileLifetime }); this.fireCooldowns.set(player.sessionId, 1 / RIFLE.fireRate); }
    });
    for (const [id, projectile] of this.projectiles) {
      const next = advanceProjectile({ x: projectile.x, z: projectile.z }, projectile.rotationY, RIFLE.projectileSpeed, deltaSeconds); projectile.x = next.x; projectile.z = next.z; projectile.remaining -= deltaSeconds;
      const hitWall = WALLS.some((wall) => circleIntersectsAabb(projectile, RIFLE.projectileRadius, wall));
      const hitPlayer = Array.from(this.state.players.values()).find((player) => player.sessionId !== projectile.ownerId && player.lifeState === "alive" && circlesIntersect(projectile, RIFLE.projectileRadius, player, PLAYER_RADIUS));
      if (hitWall || hitPlayer || projectile.remaining <= 0 || Math.abs(projectile.x) > WORLD_SIZE.width / 2 || Math.abs(projectile.z) > WORLD_SIZE.depth / 2) {
        this.projectiles.delete(id);
        if (hitPlayer) { hitPlayer.health = Math.max(0, hitPlayer.health - RIFLE.damage); if (hitPlayer.health === 0) this.kill(hitPlayer, projectile.ownerId); this.broadcast("projectileHit", { projectileId: id, targetId: hitPlayer.sessionId, damage: RIFLE.damage }); }
      }
    }
    for (const [sessionId, remaining] of this.respawnTimers) { const next = remaining - deltaSeconds; if (next > 0) this.respawnTimers.set(sessionId, next); else { const player = this.state.players.get(sessionId); if (player) { const spawn = spawns[Math.floor(Math.random() * spawns.length)]; player.x = spawn.x; player.z = spawn.z; player.health = 100; player.lifeState = "alive"; this.broadcast("playerRespawned", { playerId: sessionId }); } this.respawnTimers.delete(sessionId); } }
    this.broadcastPlayers(); this.broadcast("match", { state: this.state.matchState, remainingSeconds: this.state.remainingSeconds, winnerId: this.state.winnerId }); this.broadcast("projectiles", Array.from(this.projectiles.values()));
  }
  private restartMatch() {
    this.state.matchState = "playing"; this.state.remainingSeconds = 180; this.state.winnerId = ""; this.projectiles.clear(); this.respawnTimers.clear();
    this.state.players.forEach((player) => { player.health = 100; player.lifeState = "alive"; player.kills = 0; player.deaths = 0; player.score = 0; });
    this.broadcast("matchRestarted", {}); console.info(`[room] match restarted ${this.roomId}`);
  }

  private kill(victim: PlayerState, killerId: string) { victim.lifeState = "dead"; victim.deaths += 1; const killer = this.state.players.get(killerId); if (killer && killer !== victim) { killer.kills += 1; killer.score += 1; } this.respawnTimers.set(victim.sessionId, 3); this.broadcast("playerDied", { victimId: victim.sessionId, killerId }); }
  private broadcastPlayers() { const snapshots: PlayerSnapshot[] = Array.from(this.state.players.values()).map((player) => ({ sessionId: player.sessionId, nickname: player.nickname, x: player.x, y: player.y, z: player.z, rotationY: player.rotationY, health: player.health, lifeState: player.lifeState, kills: player.kills, deaths: player.deaths, score: player.score })); this.broadcast("players", snapshots); }
  private isValidInput(value: unknown): value is PlayerInput { if (!value || typeof value !== "object") return false; const input = value as Record<string, unknown>; return Number.isInteger(input.sequence) && Number.isFinite(input.moveX) && Number.isFinite(input.moveZ) && Number.isFinite(input.aimYaw) && typeof input.fire === "boolean" && Math.abs(input.moveX as number) <= 1 && Math.abs(input.moveZ as number) <= 1; }
}
