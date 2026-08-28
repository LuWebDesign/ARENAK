# ARENAK

ARENAK is a TypeScript multiplayer arena game. The initial vertical slice keeps gameplay in Phaser and simulation authoritative on a Colyseus server.

## Prerequisites

- Node.js 20+
- pnpm 9+ (or `corepack enable`)

## Local development

```bash
pnpm install
pnpm dev
```

Open the Vite URL in two browser tabs. Each tab joins the same `game_room`; players are rendered as circles and move with WASD or arrow keys.

Useful checks:

```bash
pnpm typecheck
pnpm test
pnpm build
```

The server listens on `ws://localhost:2567` and the web client on Vite's default port. Copy `.env.example` to `.env` to override the client server URL or server port.

## Current milestone

Milestone 1 establishes the monorepo, Phaser client, Colyseus `GameRoom`, typed input protocol, player join/leave, server-authoritative movement, world boundaries, and a minimal placeholder arena. Combat and the remaining V0.1 rules are intentionally not implemented yet.
