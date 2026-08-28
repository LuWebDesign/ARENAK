import * as BABYLON from "babylonjs";
import { Client, Room } from "colyseus.js";
import { WALLS, WORLD_SIZE, type MatchSnapshot, type PlayerInput, type PlayerSnapshot, type ProjectileSnapshot } from "@arenak/shared";
import "./style.css";

type VisualPlayer = { mesh: BABYLON.Mesh; healthBar: BABYLON.Mesh; label: HTMLDivElement };

class ArenaGame {
  private readonly canvas = document.querySelector<HTMLCanvasElement>("#game")!;
  private readonly engine = new BABYLON.Engine(this.canvas, true);
  private readonly scene = new BABYLON.Scene(this.engine);
  private readonly camera = new BABYLON.FreeCamera("camera", new BABYLON.Vector3(0, 18, -14), this.scene);
  private readonly players = new Map<string, VisualPlayer>();
  private readonly bullets = new Map<number, BABYLON.Mesh>();
  private readonly snapshots = new Map<string, PlayerSnapshot>();
  private room!: Room;
  private keys = new Set<string>();
  private sequence = 0;
  private status!: HTMLElement;
  private hud!: HTMLElement;
  private lastAimYaw = 0;
  private mouseDown = false;
  private aimMarker?: BABYLON.Mesh;
  private aimLine?: BABYLON.LinesMesh;
  private restartButton?: HTMLButtonElement;
  private match: MatchSnapshot = { state: "waiting", remainingSeconds: 180, winnerId: null };

  async start() {
    this.status = document.querySelector("#status")!;
    this.hud = document.querySelector("#hud")!;
    this.setupScene();
    this.engine.resize();
    window.addEventListener("keydown", (event) => this.keys.add(event.key.toLowerCase()));
    window.addEventListener("keyup", (event) => this.keys.delete(event.key.toLowerCase()));
    this.canvas.addEventListener("pointermove", (event) => { this.lastAimYaw = this.calculateAimYaw(event); });
    this.canvas.addEventListener("pointerdown", (event) => { if (event.button === 0) this.mouseDown = true; });
    window.addEventListener("pointerup", (event) => { if (event.button === 0) this.mouseDown = false; });

    const nickname = document.querySelector<HTMLInputElement>("#nickname")!;
    document.querySelector<HTMLButtonElement>("#create-room")!.onclick = () => this.connect("create", nickname.value);
    document.querySelector<HTMLButtonElement>("#join-room")!.onclick = () => this.connect("join", nickname.value, document.querySelector<HTMLInputElement>("#room-code")!.value);
    this.engine.runRenderLoop(() => this.update());
    window.addEventListener("resize", () => this.engine.resize());
  }

  private async connect(mode: "create" | "join", nickname: string, roomId = "") {
    this.status.textContent = "Connecting…";
    const client = new Client(import.meta.env.VITE_GAME_SERVER_URL ?? "ws://localhost:2567");
    this.room = mode === "create" ? await client.create("game_room", { nickname: nickname.trim() || "Guest" }) : await client.joinById(roomId.trim(), { nickname: nickname.trim() || "Guest" });
    document.querySelector("#lobby")!.classList.add("hidden"); document.querySelector("#game")!.classList.remove("hidden"); this.engine.resize();
    this.status.textContent = `Connected · room ${this.room.roomId}`;
    document.querySelector("#room-display")!.textContent = `ROOM CODE: ${this.room.roomId}`;
    this.room.onMessage("players", (snapshots: PlayerSnapshot[]) => this.syncPlayers(snapshots));
    this.room.onMessage("projectiles", (snapshots: ProjectileSnapshot[]) => this.syncProjectiles(snapshots));
    this.room.onMessage("match", (match: MatchSnapshot) => { this.match = match; if (match.state === "waiting") this.status.textContent = "Waiting for another player…"; });
        this.room.onMessage("matchStarted", () => { this.status.textContent = `Match started · room ${this.room.roomId}`; });
    this.room.onMessage("matchEnded", (result: { winnerId: string }) => { this.status.textContent = result.winnerId === this.room.sessionId ? "MATCH ENDED · YOU WIN" : "MATCH ENDED"; this.showRestartButton(); });
    this.room.onMessage("matchRestarted", () => { this.status.textContent = `Connected · room ${this.room.roomId}`; this.restartButton?.remove(); this.restartButton = undefined; });
  }

  private setupScene() {
    this.scene.clearColor = new BABYLON.Color4(0.04, 0.06, 0.1, 1);
    this.camera.setTarget(BABYLON.Vector3.Zero()); this.camera.rotation.x = Math.PI / 3; this.camera.minZ = 0.1;
    new BABYLON.HemisphericLight("sun", new BABYLON.Vector3(0, 1, 0), this.scene).intensity = 0.9;
    const ground = BABYLON.MeshBuilder.CreateGround("ground", { width: WORLD_SIZE.width, height: WORLD_SIZE.depth }, this.scene);
    ground.material = this.material("ground", new BABYLON.Color3(0.12, 0.18, 0.2));
    this.aimMarker = BABYLON.MeshBuilder.CreateSphere("aim-marker", { diameter: 0.18 }, this.scene); this.aimMarker.material = this.material("aim-marker-material", new BABYLON.Color3(1, 0.9, 0.1)); this.aimMarker.setEnabled(false);
    this.box("north-wall", 0, 1, WORLD_SIZE.depth / 2, WORLD_SIZE.width, 2, 0.5); this.box("south-wall", 0, 1, -WORLD_SIZE.depth / 2, WORLD_SIZE.width, 2, 0.5);
    this.box("east-wall", WORLD_SIZE.width / 2, 1, 0, 0.5, 2, WORLD_SIZE.depth); this.box("west-wall", -WORLD_SIZE.width / 2, 1, 0, 0.5, 2, WORLD_SIZE.depth);
    WALLS.forEach((wall, index) => this.box(`cover-${index}`, wall.x, 0.75, wall.z, wall.width, 1.5, wall.depth));
  }

  private update() {
    if (!this.room) return;
    const moveX = Number(this.keys.has("d") || this.keys.has("arrowright")) - Number(this.keys.has("a") || this.keys.has("arrowleft"));
    const moveZ = Number(this.keys.has("w") || this.keys.has("arrowup")) - Number(this.keys.has("s") || this.keys.has("arrowdown"));
    this.room.send("input", { sequence: this.sequence++, moveX, moveZ, aimYaw: this.lastAimYaw, fire: this.mouseDown } satisfies PlayerInput);
    this.snapshots.forEach((snapshot, id) => { const visual = this.players.get(id); if (!visual) return; const target = new BABYLON.Vector3(snapshot.x, snapshot.y, snapshot.z);
      const smoothing = id === this.room.sessionId ? 0.35 : 0.2;
      visual.mesh.setEnabled(snapshot.lifeState === "alive"); visual.healthBar.setEnabled(snapshot.lifeState === "alive"); visual.mesh.position = BABYLON.Vector3.Lerp(visual.mesh.position, target, smoothing);
      visual.mesh.rotation.y = BABYLON.Scalar.Lerp(visual.mesh.rotation.y, snapshot.rotationY, smoothing);
      visual.healthBar.position.set(visual.mesh.position.x, visual.mesh.position.y + 1.05, visual.mesh.position.z); visual.healthBar.scaling.x = Math.max(0, snapshot.health / 100);
      visual.label.textContent = `${snapshot.nickname} · HP ${snapshot.health}${snapshot.lifeState === "dead" ? " · DEAD" : ""} · K ${snapshot.kills}`; });
    const local = this.snapshots.get(this.room.sessionId);
    const localVisual = this.players.get(this.room.sessionId);
    if (local && localVisual) { this.camera.position = BABYLON.Vector3.Lerp(this.camera.position, new BABYLON.Vector3(localVisual.mesh.position.x, 18, localVisual.mesh.position.z - 14), 0.12); this.hud.textContent = `HP: ${local.health} / 100 · Kills: ${local.kills} · Deaths: ${local.deaths} · Score: ${local.score} · Time: ${Math.ceil(this.match.remainingSeconds)}s`; }
    this.scene.render();
  }

  private showRestartButton() { if (this.restartButton) return; this.restartButton = document.createElement("button"); this.restartButton.textContent = "PLAY AGAIN"; this.restartButton.className = "restart-button"; this.restartButton.onclick = () => this.room.send("restart"); document.querySelector("#app")!.append(this.restartButton); }

  private syncPlayers(snapshots: PlayerSnapshot[]) {
    const list = document.querySelector("#players-list")!;
    list.textContent = `Players ${snapshots.length}/4`;
    snapshots.forEach((snapshot) => { const row = document.createElement("div"); row.textContent = `• ${snapshot.nickname}`; list.append(row); });
    const incoming = new Set(snapshots.map((snapshot) => snapshot.sessionId)); this.snapshots.clear(); snapshots.forEach((snapshot) => this.snapshots.set(snapshot.sessionId, snapshot));
    snapshots.forEach((snapshot) => { if (!this.players.has(snapshot.sessionId)) this.addPlayer(snapshot); }); this.players.forEach((_visual, id) => { if (!incoming.has(id)) this.removePlayer(id); });
  }

  private syncProjectiles(snapshots: ProjectileSnapshot[]) {
    const incoming = new Set(snapshots.map((snapshot) => snapshot.id));
    snapshots.forEach((snapshot) => { let bullet = this.bullets.get(snapshot.id); if (!bullet) { bullet = BABYLON.MeshBuilder.CreateSphere(`bullet-${snapshot.id}`, { diameter: 0.24 }, this.scene); bullet.material = this.material(`bullet-material-${snapshot.id}`, new BABYLON.Color3(1, 0.85, 0.1)); this.bullets.set(snapshot.id, bullet); } bullet.position.set(snapshot.x, snapshot.y, snapshot.z); });
    this.bullets.forEach((bullet, id) => { if (!incoming.has(id)) { bullet.dispose(); this.bullets.delete(id); } });
  }

  private addPlayer(snapshot: PlayerSnapshot) { const mesh = BABYLON.MeshBuilder.CreateCapsule(`player-${snapshot.sessionId}`, { height: 1.5, radius: 0.5 }, this.scene); mesh.material = this.material(`player-material-${snapshot.sessionId}`, snapshot.sessionId === this.room.sessionId ? new BABYLON.Color3(0.1, 0.65, 1) : new BABYLON.Color3(1, 0.3, 0.1)); const healthBar = BABYLON.MeshBuilder.CreateBox(`health-${snapshot.sessionId}`, { width: 1.2, height: 0.1, depth: 0.08 }, this.scene); healthBar.material = this.material(`health-material-${snapshot.sessionId}`, new BABYLON.Color3(0.15, 0.9, 0.25)); const label = document.createElement("div"); label.className = "player-label"; label.textContent = `${snapshot.nickname} · HP ${snapshot.health}${snapshot.lifeState === "dead" ? " · DEAD" : ""}`; document.querySelector("#app")!.append(label); this.players.set(snapshot.sessionId, { mesh, healthBar, label }); }
  private removePlayer(id: string) { const visual = this.players.get(id); visual?.mesh.dispose(); visual?.healthBar.dispose(); visual?.label.remove(); this.players.delete(id); }
  private box(name: string, x: number, y: number, z: number, width: number, height: number, depth: number) { const mesh = BABYLON.MeshBuilder.CreateBox(name, { width, height, depth }, this.scene); mesh.position.set(x, y, z); mesh.material = this.material(name, new BABYLON.Color3(0.28, 0.34, 0.4)); }
  private material(name: string, color: BABYLON.Color3) { const material = new BABYLON.StandardMaterial(name, this.scene); material.diffuseColor = color; return material; }
  private calculateAimYaw(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect(); const scaleX = this.engine.getRenderWidth() / rect.width; const scaleY = this.engine.getRenderHeight() / rect.height;
    const pick = this.scene.pick((event.clientX - rect.left) * scaleX, (event.clientY - rect.top) * scaleY, (mesh) => mesh.name === "ground");
    const local = this.room && this.snapshots.get(this.room.sessionId);
    if (pick?.hit && pick.pickedPoint && local) {
      const target = pick.pickedPoint; this.aimMarker?.setEnabled(true); this.aimMarker?.position.set(target.x, 0.12, target.z);
      this.aimLine?.dispose(); this.aimLine = BABYLON.MeshBuilder.CreateLines("aim-line", { points: [new BABYLON.Vector3(local.x, 0.08, local.z), new BABYLON.Vector3(target.x, 0.08, target.z)] }, this.scene); this.aimLine.color = new BABYLON.Color3(1, 0.85, 0.1);
      return Math.atan2(target.x - local.x, target.z - local.z);
    }
    return this.lastAimYaw;
  }
}

document.querySelector("#app")!.innerHTML = '<div id="lobby"><h1>ARENAK</h1><input id="nickname" placeholder="Nickname" maxlength="20" /><input id="room-code" placeholder="Room code to join" /><div><button id="create-room">CREATE ROOM</button><button id="join-room">JOIN ROOM</button></div></div><canvas id="game" class="hidden"></canvas><div id="status">Starting…</div><div id="room-display"></div><div id="players-list">Players 0/4</div><div id="hud">HP: —</div>';
new ArenaGame().start().catch((error) => { document.querySelector("#status")!.textContent = `Connection error: ${error.message}`; });
