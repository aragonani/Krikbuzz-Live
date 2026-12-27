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

The API starts listening only after it connects to MongoDB and, if configured, Redis. `PORT` changes its port. In the default same-origin setup, the browser uses relative `/api` and `/ws` paths. Next.js rewrites those paths to `API_ORIGIN`, which defaults to `http://localhost:4000`. Set `API_ORIGIN` for the web process before development or build if that backend address changes. The Docker rehearsal routes both paths through Nginx instead.

For a split frontend and API deployment, set the web build variable `NEXT_PUBLIC_API_ORIGIN` to the API's public HTTPS origin, such as `https://your-api.example.com`, without `/api`. The browser sends HTTP requests and the WebSocket directly to that origin. This value is included in the client build and must never contain credentials. Rebuild and redeploy the frontend when it changes. On the API, set `CLIENT_ORIGIN` to the exact frontend origin for CORS. The hosting provider must support WebSocket upgrades at `/ws`.

For a containerized local deployment rehearsal, production configuration and release checks, see [DEPLOYMENT.md](DEPLOYMENT.md). The Docker Compose configuration binds the proxy to localhost and is intended for local verification.

For the split Vercel and Render configuration, `apps/web/vercel.json` installs the monorepo dependencies and builds the shared package before the web app. The Render Blueprint in `render.yaml` configures a Node 22 free-tier API service and requires deployment-specific environment values. Set `NEXT_PUBLIC_API_ORIGIN` to the Render API origin in the frontend build and `CLIENT_ORIGIN` to the Vercel frontend origin on the API. Never put database credentials, `JWT_SECRET` or `GROQ_API_KEY` in a public frontend variable. Confirm build settings and test the deployed HTTP and WebSocket paths on the chosen hosts. A free service that sleeps cannot keep the demo running continuously.

## Watch the demo

Open the home page without signing in. The writer API starts a simulated India vs Australia T20 under match ID `demo` and attempts a delivery immediately and every 2.5 seconds. No seed or admin request is needed. The match runs without spectators while the writer and MongoDB are available. Run exactly one simulator writer. On restart it resumes from MongoDB.

RTK Query fetches an initial scoreboard, then applies WebSocket updates. The page keeps its last score while reconnecting and resumes from the last consecutive sequence it received. A final score stays visible for one tick. A new innings or match then begins. Player names are illustrative and all scores are simulated.

## Predictions

Sign in as a fan, choose a run range in **Predict the runs**, and select **Lock in prediction**. The screen shows the team and over to predict. Each pick is final. The first delivery closes the over to new picks, even if it is a wide or no-ball. An exact range earns 10 points, a neighbouring range earns 3, and any other pick earns 0. For example, if the over costs 11 runs, picking `6-10` earns 3 points.

The public leaderboard ranks fans by total points and then exact picks. Each new demo match starts a fresh board. The last scheduled over opens picks for the following innings or match. A shortened over counts all runs scored, including extras. A pick for an over that never begins is void.

## Fan chat

Open the match in two browser tabs and sign in as a fan in one. Send a message and watch it appear in both tabs. Anyone can read the latest 50 messages. History belongs to the match ID, so the demo room continues across simulated match cycles. Press Enter or select **Send** to post.

With `GROQ_API_KEY` empty, the demo shows **Basic filter active**. A small local list catches some common insults and threats, including some Hindi and Hinglish terms. This mode can miss contextual abuse and flag harmless uses of words. It makes no AI requests.

To enable AI moderation, add `GROQ_API_KEY` to the server's ignored `apps/server/.env` file and restart the API. Keep this key server-side. After the local filter, the API sends the submitted text to [Groq Chat Completions](https://console.groq.com/docs/api-reference) using the preview `openai/gpt-oss-safeguard-20b` moderation model. Commentary and question classification continue using `openai/gpt-oss-20b`. Blocked messages return 422. A provider failure, rate limit, invalid verdict or four-second timeout returns 503. Neither case stores or broadcasts the message. The test suite mocks Groq and needs no provider credentials.

Each fan can submit five valid chat requests in a rolling ten-second window across rooms. Moderated attempts count, including rejections and provider outages. A sixth request returns 429 with a `Retry-After` header and `retryAfter` in seconds. The form keeps the draft while the fan waits.

## Commentary and Ask the match

In **Ball by ball**, each new delivery has an immediate factual line. With the same server-side `GROQ_API_KEY` set, the API adds a short reaction in the background. An **AI** label identifies enriched lines. Only the delivery outcome goes to Groq. Validated reactions for identical outcomes are stored in MongoDB and reused across restarts, including during provider outages. Slow, invalid or rate-limited requests leave the factual line available. No key is required to follow the match.

Use **Ask the match** without signing in. Try “Who is the top scorer?”, “What happened on the last ball?” or “How many runs are needed to win?” Each answer is a snapshot. Top scorer covers the current match across both innings unless you specify “this innings”. Score, run rate, wickets, extras and boundaries refer to the current innings. The chase and result depend on the state of play.

Common questions work locally. With a key, the server sends unfamiliar wording to Groq for classification. Only server code supplies names and figures from MongoDB. Predictions about the future, past matches, individual player lookups and unrelated questions are outside the supported topics. If the provider is unavailable, try a suggested question.

## Innings recaps, offline access and alerts

- **Innings recap** appears below the scoreboard after an innings ends. Expand either of the last two completed innings to see its score, target or result and exactly three highlights. Groq composes a constrained opening and selects highlights from scorecard facts. Without a usable response, the server saves a local recap.
- **Offline scorecard** works on localhost or HTTPS in browsers with service workers and local storage. Visit the home page online, wait for the score and worker to load, then disconnect and reopen the home page. The read-only scorecard includes a timestamp, innings, batting, bowling and chase details. Reconnecting reloads the live page. Install the app through your browser’s install option where available.
- **Voice input** is available in Ask the match. Select **Use microphone**, speak in English, review or edit the transcript and press **Ask**. Recognition uses the browser’s speech service with Indian English selected. Browser support and microphone permission are required. The API only receives the submitted question text.
- **Wicket alerts** require a configured server, a fan account and a browser supporting Web Push. Sign in, select **Turn on** and grant notification permission. Alerts are tied to this browser and continue across sign-out and demo cycles. Use **Turn off** on the same device to unsubscribe. Clicking an alert opens or focuses the match.

For a fresh development environment, run `npm run push:setup` once after copying the environment example and before starting the API. This appends a stable VAPID key pair to the ignored server environment file. Keep the private key secret. Configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` on the deployed API. Use a public HTTPS contact URL or a valid `mailto:` address for the subject. The local default is unsuitable for Apple Push. Missing push configuration disables alerts while offline access remains available.

## Commands

| Command                | Purpose                                                                  |
| ---------------------- | ------------------------------------------------------------------------ |
| `npm run dev`          | Run the frontend and API together                                        |
| `npm run build`        | Build both applications                                                  |
| `npm run typecheck`    | Type-check both applications                                             |
| `npm test`             | Run API tests, including database tests when TEST_MONGODB_URI is set     |
| `npm run test:ws`      | Check 50 clients against an already running app at http://localhost:3000 |
| `npm run seed`         | Create local fan and admin accounts                                      |
| `npm run lint`         | Check code with ESLint                                                   |
| `npm run format:check` | Check formatting with Prettier                                           |
| `npm run format`       | Format project files                                                     |

Run `npm run build -w @krikbuzz/shared` before starting either application individually with `npm run dev -w @krikbuzz/web` or `npm run dev -w @krikbuzz/server`. Run `npm run dev -w @krikbuzz/shared` in another terminal to rebuild shared code as it changes. When running the API individually, its working directory is `apps/server`, so its `.env` is loaded automatically. The health endpoint returns `{ "status": "ok" }`. It is a liveness response and does not report subsequent database disconnections.

## Test accounts

Set two different passwords in `apps/server/.env` before running `npm run seed` against a development database. The script preserves existing credentials and fails if an address belongs to a different role. Public signup always creates a fan.

| Email               | Role  | Password setting      |
| ------------------- | ----- | --------------------- |
| fan@krikbuzz.test   | Fan   | `SEED_FAN_PASSWORD`   |
| admin@krikbuzz.test | Admin | `SEED_ADMIN_PASSWORD` |

## API

| Route                                 | Input and behavior                                                                                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/auth/signup`               | JSON with `name`, `email`, `password`. Returns 201 with `{ token, user }`, or 409 for a duplicate address.                                                                                                   |
| `POST /api/auth/login`                | JSON with `email`, `password`. Returns 200 with `{ token, user }`, or 401 for invalid credentials.                                                                                                           |
| `GET /api/auth/me`                    | Requires `Authorization: Bearer <token>`. Returns `{ user }` with the current role.                                                                                                                          |
| `GET /api/matches`                    | Public. Returns `{ matches }` including the current score, innings card, cycle and latest sequence.                                                                                                          |
| `GET /api/ready`                      | Returns 200 when the MongoDB connection and configured Redis relay report ready, otherwise 503. The required health endpoint remains a process liveness check.                                               |
| `POST /api/matches/:id/ask`           | Public. Send `{"question":"Who is the top scorer?"}` (1–300 characters). Returns 200 with `{ "answer": "..." }` including refusals, 400 for malformed input or 404 for an unknown match.                     |
| `POST /api/matches/:id/predictions`   | Fan token. Send `{"innings":1,"over":1,"bucket":"6-10"}` for the second over. Optional `cycle` rejects stale picks. Returns 201, 400 for invalid input or 409 for a closed, duplicate or out-of-window pick. |
| `GET /api/matches/:id/predictions`    | Fan token. Returns the caller's `{ predictions }` for this match and any advance pick for the next cycle.                                                                                                    |
| `GET /api/matches/:id/leaderboard`    | Public. Returns `{ matchId, cycle, seq, leaderboard }` with user ID, display name, points, exact picks (`correct`) and scored picks (`played`).                                                              |
| `GET /api/matches/:id/chat`           | Public. Returns `{ messages, moderation }` newest first, with moderation mode `local` or `groq`.                                                                                                             |
| `POST /api/matches/:id/chat`          | Fan token. Send `{"text":"Great catch!"}` with 1–500 characters. Returns 201 with `{ message }`, 400 for invalid text, 401 without login, 403 for an admin or 404 for an unknown match.                      |
| `GET /api/matches/:id/balls?since=42` | Public. Returns `{ balls }` in ascending order after sequence 42. The default cursor is 0. Invalid cursors return 400 and unknown matches return 404.                                                        |
| `POST /api/matches/:id/simulate`      | Requires an admin Bearer token. Advances one delivery and returns 202 with `{ ball }`, 401 without authentication, 403 for a fan or 404 for an unknown match.                                                |

Signup accepts a display name of 1–60 characters and a password of at least 8 characters and at most 72 UTF-8 bytes. Invalid request bodies return 400. The web client keeps the access token in memory. Sign-out or page reload clears the local session. A previously issued token expires after one hour.

The public `GET /api/matches/:id/summaries` endpoint returns `{ summaries }` newest first, limited to two. `GET /api/matches/push-key` returns `{ publicKey }` or a null public key. Fan-authenticated `POST /api/matches/:id/subscriptions` accepts a browser subscription with `endpoint` and `keys`. `DELETE` on the same path accepts `{ endpoint }`. Successful writes return 204.

## WebSocket contract and latency test

Open `ws://localhost:3000/ws?matchId=demo&since=42` to receive deliveries after 42 in order, followed by live deliveries. The Express port also serves this path. Use `wss://` over HTTPS. Scores are public. No subscription message or token is required. Start with the latest `seq` from `GET /api/matches` to skip older history.

Delivery messages include `type: "ball"`, `matchId`, `seq`, `createdAt`, delivery details and the resulting `score`. Live frames and the last replay frame include the innings `card`. The default cursor is zero. Unknown matches, missing match IDs, duplicate parameters and invalid or future cursors close with code 1008.

The same socket sends `type: "summary"` after saving a recap. Merge recaps by match, cycle and innings. The socket sends `type: "leaderboard"` with the public standings after scoring picks. Its `seq` identifies the closing delivery. Only ball frames advance the replay cursor. Refresh recaps, standings and personal picks over HTTP when reconnecting.

New ball frames include `commentary` and `commentarySource` (`local` or `groq`). A later `{ type: "commentary", matchId, seq, commentary }` updates the matching delivery in place. Keep the ball cursor unchanged. HTTP history and replay include the latest saved text.

Approved messages arrive as `type: "chat"` with `id`, `matchId`, `userId`, `name`, `text` and `createdAt`. Refresh chat history over HTTP on reconnect. Merge by message ID to avoid duplicates from the POST response and live echo.

With the app running, use `npm run test:ws` or pass an HTTP(S) origin, for example `npm run test:ws -- http://localhost:4000`. The test opens 50 sockets, checks three consecutive live balls per client, disconnects one fan for two deliveries, then checks replay and the next live ball against a connected fan. It reports median, p95 and worst latency. Every measured receipt must take less than 1,000 ms from the server's ball creation timestamp. Synchronize client and server clocks for remote tests. Replayed messages are excluded from latency measurements.

## Redis with two API instances

Set `REDIS_URL=redis://127.0.0.1:6379` in the environment of both local API processes and point both to the same MongoDB database. Set `SIMULATOR_ENABLED=true` on exactly one process and `SIMULATOR_ENABLED=false` on the other, with distinct `PORT` values. The second instance rejects admin simulation. A deployment load balancer must forward WebSocket upgrades and route prediction and simulation writes to the writer.

Redis pub/sub fans out committed ball, chat, commentary, leaderboard and summary events. During Redis disruption the hub disconnects clients so they reconnect and replay committed balls from MongoDB. Pub/sub is ephemeral and this setup requires proper coordination of the single writer. Prediction submissions must be routed to the writer because their cutoff is serialized by an in-process queue. Secondary instances return 503 for prediction submissions.

To run the two-process test in PowerShell, set `TEST_MONGODB_URI` and `TEST_REDIS_URI` to local services and run `npm test`. The test uses a temporary MongoDB database and a unique Redis channel. It opens 50 clients across both instances and checks live delivery, reconnect to the other instance, missed-ball replay and chat. A temporary TCP proxy interrupts only the writer's Redis connections, then verifies resynchronization and replay while the Redis server stays running. The other existing WebSocket test runs independently.

For commentary, saved balls that do not yet have Groq commentary are retried in the background when a writer starts and at five-second intervals. The worker honors Groq's `Retry-After` header, persists its 429 cooldown, and uses exponential backoff with jitter for failures. Cached outcomes remain available during a cooldown and without a key. The live feed includes a local factual line immediately. A missing key or sustained provider failure for an uncached outcome can leave AI commentary pending indefinitely. Monitor pending ball counts and oldest pending age.

## Database tests

Set `TEST_MONGODB_URI` in your shell to include the MongoDB suite. The tests create and remove a uniquely named database on this server. Use a local test instance with those permissions. CI supplies MongoDB 8.

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017"
npm test
```

## Status

- Implemented in Phases 1 and 1.5: workspaces, shared health contract, Next.js App Router, Redux Toolkit and RTK Query foundation, Express API, environment validation, MongoDB connection, health endpoint, structured logging, checks and CI configuration.
- Phase 2 includes signup, login, role checks, account UI, MongoDB models, indexes and demo match initialization.
- Phase 3 includes scoring, continuous simulation, stored delivery history, HTTP replay and a public scoreboard.
- Phase 4 includes single-instance WebSocket fan-out, ordered reconnect replay, live RTK Query updates and the 50-client check. CI runs the check against an isolated API with MongoDB.
- Phase 5 adds a responsive match centre and recent delivery feed with loading, empty and error states. The feed retrieves the latest 20 deliveries from the existing HTTP replay endpoint as the live score advances.
- Phase 6 adds next-over picks, automatic scoring, personal results and a live leaderboard. The API uses innings 1 or 2, zero-based over indices and buckets `0-5`, `6-10` or `11+`. The screen numbers overs from 1.
- Phase 7 adds live fan chat, stored history, per-account rate limiting, a basic local filter and optional Groq moderation.
- Phase 8 adds asynchronous commentary, stored updates, public match questions and a mobile question form.
- Phase 9 adds innings summaries, a PWA with an offline scorecard, voice questions and optional Web Push wicket alerts.
- Phase 10 adds Redis fan-out, cross-instance replay tests and persistent commentary retries.
- Phase 11 adds a containerized deployment rehearsal and readiness checks. The frontend supports a separate public API origin for Vercel and Render. Verify any public deployment, including its WebSocket route, through its actual public origin.
- The frontend includes skeleton loading states with reduced-motion support.

## AI usage log

Phase 9 used Codex for implementation and tests and Ponytail for complexity review. Groq receives an innings score and candidate facts. The server validates the response template and three distinct fact indices before substituting the actual match figures.

Phase 11 used Codex for container configuration, deployment documentation, readiness checks and tests. Ponytail was used for code complexity review. A subsequent moderation fix uses Groq's GPT-OSS Safeguard 20B preview model, tested with a greeting and an insult.

Codex assisted with setup, authentication, MongoDB models, scoring, simulation, WebSocket replay, mobile UI, predictions, chat, commentary, Q&A, documentation and tests through Phase 8. Ponytail guided complexity reviews. Tests mock responses, malformed output, delays and provider failure. Live Phase 8 smoke checks exercised commentary and classification and also encountered HTTP 429 rate limits.
