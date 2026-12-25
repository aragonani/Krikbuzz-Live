# Krikbuzz Live

A live cricket match centre in development. The workspace contains a Next.js client, an Express API and a shared contracts package.

## Requirements

- Node.js 20.19 or later and npm
- A running MongoDB instance, locally or on MongoDB Atlas

## Local setup

1. Run `npm install` in the repository root.
2. For a fresh checkout, copy `.env.example` to `apps/server/.env`. Set `MONGODB_URI` to your database. The example uses a local MongoDB server on port 27017.
3. Generate a random signing key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and set `JWT_SECRET` in that file. Never commit this file or use the signing key as an account password.
4. Optionally create the two test accounts below with `npm run seed`.
5. Run `npm run dev` from the root and open `http://localhost:3000`. The API runs on port 4000 and `GET http://localhost:3000/api/health` is forwarded to it.

The API starts listening only after it connects to MongoDB. `PORT` changes its port. If changed, set `API_ORIGIN` for the web process to the corresponding origin, for example `http://localhost:4001`. `CLIENT_ORIGIN` controls API CORS. The web application forwards HTTP `/api` requests to the API using `API_ORIGIN`, which defaults to `http://localhost:4000`. A WebSocket proxy will be designed when realtime is implemented.

## Commands

| Command                | Purpose                                                              |
| ---------------------- | -------------------------------------------------------------------- |
| `npm run dev`          | Run the frontend and API together                                    |
| `npm run build`        | Build both applications                                              |
| `npm run typecheck`    | Type-check both applications                                         |
| `npm test`             | Run API tests, including database tests when TEST_MONGODB_URI is set |
| `npm run seed`         | Create local fan and admin accounts                                  |
| `npm run lint`         | Check code with ESLint                                               |
| `npm run format:check` | Check formatting with Prettier                                       |
| `npm run format`       | Format project files                                                 |

Run `npm run build -w @krikbuzz/shared` before starting either application individually with `npm run dev -w @krikbuzz/web` or `npm run dev -w @krikbuzz/server`. Run `npm run dev -w @krikbuzz/shared` in another terminal to rebuild shared code as it changes. When running the API individually, its working directory is `apps/server`, so its `.env` is loaded automatically. The health endpoint returns `{ "status": "ok" }`. It is a liveness response and does not report subsequent database disconnections.

## Test accounts

Set two different passwords in `apps/server/.env` before running `npm run seed` against a development database. The script preserves existing credentials and fails if an address belongs to a different role. Public signup always creates a fan.

| Email               | Role  | Password setting      |
| ------------------- | ----- | --------------------- |
| fan@krikbuzz.test   | Fan   | `SEED_FAN_PASSWORD`   |
| admin@krikbuzz.test | Admin | `SEED_ADMIN_PASSWORD` |

## API

| Route                            | Input and behavior                                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/auth/signup`          | JSON with `name`, `email`, `password`. Returns 201 with `{ token, user }`, or 409 for a duplicate address.                                                                                 |
| `POST /api/auth/login`           | JSON with `email`, `password`. Returns 200 with `{ token, user }`, or 401 for invalid credentials.                                                                                         |
| `GET /api/auth/me`               | Requires `Authorization: Bearer <token>`. Returns `{ user }` with the current role.                                                                                                        |
| `GET /api/matches`               | Public. Returns `{ matches }` including the India vs Australia demo.                                                                                                                       |
| `POST /api/matches/:id/simulate` | Requires an admin Bearer token. Returns 202 after recording the request, 401 without authentication, 403 for a fan, or 404 for an unknown match. Ball generation is scheduled for Phase 3. |

Signup accepts a display name of 1–60 characters and a password of at least 8 characters and at most 72 UTF-8 bytes. Invalid request bodies return 400. The web client keeps the access token in memory. Sign-out or page reload clears the local session. A previously issued token expires after one hour.

## Database tests

Set `TEST_MONGODB_URI` in your shell to include the MongoDB suite. The tests create and remove a uniquely named database on this server. Use a local test instance with those permissions. CI supplies MongoDB 8.

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017"
npm test
```

## Status

- Implemented in Phases 1 and 1.5: workspaces, shared health contract, Next.js App Router, Redux Toolkit and RTK Query foundation, Express API, environment validation, MongoDB connection, health endpoint, structured logging, checks and CI configuration.
- Phase 2 includes signup, login, role checks, account UI, MongoDB models, indexes and demo match initialization.
- Upcoming work includes the simulator, WebSocket replay, prediction settlement, chat, AI, notifications and public deployment.

## AI usage log

Codex assisted with project scaffolding, configuration, authentication, MongoDB models, documentation and tests through Phase 2. Ponytail guided a code complexity review. Application AI features are planned for a later phase.
