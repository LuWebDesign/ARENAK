import colyseus from "colyseus";
import wsTransport from "@colyseus/ws-transport";
import type { Server as ColyseusServer } from "colyseus";
const { Server } = colyseus;
const { WebSocketTransport } = wsTransport;
import { GameRoom } from "./room.js";

const port = Number(process.env.PORT ?? 2567);
const gameServer = new Server({ transport: new WebSocketTransport() });
gameServer.define("game_room", GameRoom);

await gameServer.listen(port);
console.info(`[server] ARENAK listening on ws://localhost:${port}`);
