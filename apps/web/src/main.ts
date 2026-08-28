import * as BABYLON from "babylonjs";
import { Client, Room } from "colyseus.js";
import { WORLD_SIZE, type PlayerInput, type PlayerSnapshot } from "@arenak/shared";
import "./style.css";

type VisualPlayer = { mesh: BABYLON.Mesh; label: HTMLDivElement };

class ArenaGame {
  private readonly canvas = document.querySelector<HTMLCanvasElement>("#game")!;
  private readonly engine = new BABYLON.Engine(this.canvas, true);
  private readonly scene = new BABYLON.Scene(this.engine);
  private readonly camera = new BABYLON.FreeCamera("camera", new BABYLON.Vector3(0, 18, -14), this.scene);
  private readonly players = new Map<string, VisualPlayer>();
  private readonly snapshots = new Map<string, PlayerSnapshot>();
  private room!: Room;
  private keys = new Set<string>();
  private sequence = 0;
  private status!: HTMLElement;
  private lastAimYaw = 0;

  async start() {
    this.status = document.querySelector("#status")!;
    this.setupScene();
    window.addEventListener("keydown", (event) => this.keys.add(event.key.toLowerCase()));
    window.addEventListener("keyup", (event) => this.keys.delete(event.key.toLowerCase()));
    this.canvas.addEventListener("pointermove", (event) => { this.lastAimYaw = this.calculateAimYaw(event); });
    this.canvas.addEventListener("pointerdown", () => this.canvas.requestPointerLock());

    this.status.textContent = "Connecting…";
    const client = new Client(import.meta.env.VITE_GAME_SERVER_URL ?? "ws://localhost:2567");
    this.room = await client.joinOrCreate("game_room", { nickname: `Guest-${Math.floor(Math.random() * 1000)}` });
    this.status.textContent = `Connected · room ${this.room.roomId}`;
    this.room.onMessage("players", (snapshots: PlayerSnapshot[]) => this.syncPlayers(snapshots));

    this.engine.runRenderLoop(() => this.update());
    window.addEventListener("resize", () => this.engine.resize());
  }

  private setupScene() {
    this.scene.clearColor = new BABYLON.Color4(0.04, 0.06, 0.1, 1);
    this.camera.setTarget(BABYLON.Vector3.Zero());
    this.camera.rotation.x = Math.PI / 3;
    this.camera.minZ = 0.1;
    new BABYLON.HemisphericLight("sun", new BABYLON.Vector3(0, 1, 0), this.scene).intensity = 0.9;
    const ground = BABYLON.MeshBuilder.CreateGround("ground", { width: WORLD_SIZE.width, height: WORLD_SIZE.depth }, this.scene);
    ground.material = this.material("ground", new BABYLON.Color3(0.12, 0.18, 0.2));
    this.box("north-wall", 0, 1, WORLD_SIZE.depth / 2, WORLD_SIZE.width, 2, 0.5);
    this.box("south-wall", 0, 1, -WORLD_SIZE.depth / 2, WORLD_SIZE.width, 2, 0.5);
    this.box("east-wall", WORLD_SIZE.width / 2, 1, 0, 0.5, 2, WORLD_SIZE.depth);
    this.box("west-wall", -WORLD_SIZE.width / 2, 1, 0, 0.5, 2, WORLD_SIZE.depth);
    this.box("cover", 0, 0.75, 0, 7, 1.5, 1);
    this.box("cover-east", 9, 0.75, 5, 1, 1.5, 5);
    this.box("cover-west", -9, 0.75, -5, 1, 1.5, 5);
  }

  private update() {
    if (!this.room) return;
    const moveX = Number(this.keys.has("d") || this.keys.has("arrowright")) - Number(this.keys.has("a") || this.keys.has("arrowleft"));
    const moveZ = Number(this.keys.has("s") || this.keys.has("arrowdown")) - Number(this.keys.has("w") || this.keys.has("arrowup"));
    const input: PlayerInput = { sequence: this.sequence++, moveX, moveZ, aimYaw: this.lastAimYaw, fire: false };
    this.room.send("input", input);
    this.snapshots.forEach((snapshot, id) => {
      const visual = this.players.get(id);
      if (!visual) return;
      visual.mesh.position.set(snapshot.x, snapshot.y, snapshot.z);
      visual.mesh.rotation.y = snapshot.rotationY;
      visual.label.style.transform = `translate(${this.canvas.width / 2 + snapshot.x * 20}px, ${this.canvas.height / 2 + snapshot.z * 20}px)`;
    });
    const local = this.snapshots.get(this.room.sessionId);
    if (local) this.camera.position = BABYLON.Vector3.Lerp(this.camera.position, new BABYLON.Vector3(local.x, 18, local.z - 14), 0.12);
    this.scene.render();
  }

  private syncPlayers(snapshots: PlayerSnapshot[]) {
    const incoming = new Set(snapshots.map((snapshot) => snapshot.sessionId));
    this.snapshots.clear(); snapshots.forEach((snapshot) => this.snapshots.set(snapshot.sessionId, snapshot));
    snapshots.forEach((snapshot) => { if (!this.players.has(snapshot.sessionId)) this.addPlayer(snapshot); });
    this.players.forEach((_visual, id) => { if (!incoming.has(id)) this.removePlayer(id); });
  }

  private addPlayer(snapshot: PlayerSnapshot) {
    const mesh = BABYLON.MeshBuilder.CreateCapsule(`player-${snapshot.sessionId}`, { height: 1.5, radius: 0.5 }, this.scene);
    mesh.material = this.material(`player-material-${snapshot.sessionId}`, snapshot.sessionId === this.room.sessionId ? new BABYLON.Color3(0.1, 0.65, 1) : new BABYLON.Color3(1, 0.3, 0.1));
    const label = document.createElement("div"); label.className = "player-label"; label.textContent = snapshot.nickname;
    document.querySelector("#app")!.append(label);
    this.players.set(snapshot.sessionId, { mesh, label });
  }

  private removePlayer(id: string) { const visual = this.players.get(id); visual?.mesh.dispose(); visual?.label.remove(); this.players.delete(id); }
  private box(name: string, x: number, y: number, z: number, width: number, height: number, depth: number) { const mesh = BABYLON.MeshBuilder.CreateBox(name, { width, height, depth }, this.scene); mesh.position.set(x, y, z); mesh.material = this.material(name, new BABYLON.Color3(0.28, 0.34, 0.4)); }
  private material(name: string, color: BABYLON.Color3) { const material = new BABYLON.StandardMaterial(name, this.scene); material.diffuseColor = color; return material; }
  private calculateAimYaw(event: PointerEvent) { const rect = this.canvas.getBoundingClientRect(); const x = (event.clientX - rect.left) / rect.width * 2 - 1; const z = (event.clientY - rect.top) / rect.height * 2 - 1; return Math.atan2(x, z); }
}

document.querySelector("#app")!.innerHTML = '<canvas id="game"></canvas><div id="status">Starting…</div>';
new ArenaGame().start().catch((error) => { document.querySelector("#status")!.textContent = `Connection error: ${error.message}`; });
