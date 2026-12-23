# Krikbuzz Live

A live cricket match centre in development. The workspace contains a Next.js client, an Express API and a shared contracts package.

## Requirements

- Node.js 20.19 or later and npm
- A running MongoDB instance, locally or on MongoDB Atlas

## Local setup

1. Run `npm install` in the repository root.
2. Copy `.env.example` to `apps/server/.env` and set `MONGODB_URI` to your MongoDB connection string. The example points to a local MongoDB server on port 27017.
3. Run `npm run dev` from the root.
4. Open `http://localhost:3000`. The API runs on port 4000 and `GET http://localhost:3000/api/health` is forwarded to it.

The API starts listening only after it connects to MongoDB. `PORT` changes its port. If changed, set `API_ORIGIN` for the web process to the corresponding origin, for example `http://localhost:4001`. `CLIENT_ORIGIN` controls API CORS. The web application forwards HTTP `/api` requests to the API using `API_ORIGIN`, which defaults to `http://localhost:4000`. A WebSocket proxy will be designed when realtime is implemented.

## Commands

| Command                | Purpose                           |
| ---------------------- | --------------------------------- |
| `npm run dev`          | Run the frontend and API together |
| `npm run build`        | Build both applications           |
| `npm run typecheck`    | Type-check both applications      |
| `npm test`             | Run available API tests           |
| `npm run lint`         | Check code with ESLint            |
| `npm run format:check` | Check formatting with Prettier    |
| `npm run format`       | Format project files              |

Run `npm run build -w @krikbuzz/shared` before starting either application individually with `npm run dev -w @krikbuzz/web` or `npm run dev -w @krikbuzz/server`. Run `npm run dev -w @krikbuzz/shared` in another terminal to rebuild shared code as it changes. When running the API individually, its working directory is `apps/server`, so its `.env` is loaded automatically. The health endpoint returns `{ "status": "ok" }`. It is a liveness response and does not report subsequent database disconnections.

## Status

- Implemented in Phases 1 and 1.5: workspaces, shared health contract, Next.js App Router, Redux Toolkit and RTK Query foundation, Express API, environment validation, MongoDB connection, health endpoint, structured logging, checks and CI configuration.
- Future phases: authentication, live match simulator, WebSocket replay, predictions, chat, AI features and deployment.
- Test accounts and public demo: not yet available.

## AI usage log

Codex assisted with the Phase 1 and 1.5 scaffolding, configuration, documentation and tests. Application AI features are planned for a later phase.
