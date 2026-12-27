# Architecture

The monorepo contains Next.js and Express applications plus a shared contracts package. Redux Toolkit creates a store per provider instance, and RTK Query provides the client API layer. The API connects to MongoDB and, when configured, Redis before accepting requests.

By default the browser uses relative `/api` and `/ws` paths. The Next.js rewrites target `API_ORIGIN` in local development, while the container proxy routes those paths directly. When `NEXT_PUBLIC_API_ORIGIN` is set at build time, RTK Query and the WebSocket client use that public API origin directly. The server's `CLIENT_ORIGIN` supplies the allowed CORS origin for HTTP. The public variable is embedded in the frontend build and must not contain secrets.

The local container deployment uses an Nginx proxy as the same-origin entry point. It routes `/api/*` and `/ws` directly to Express and forwards the remaining requests to Next.js. MongoDB and Redis remain on the private Compose network. The proxy is bound to localhost and does not terminate TLS. See [DEPLOYMENT.md](DEPLOYMENT.md) for public-hosting requirements.

```mermaid
flowchart LR
    Browser --> Next[Next.js application]
    Browser -->|HTTP /api via proxy or direct API origin| API[Express API]
    Timer[2.5 second timer] --> Simulator
    API -->|Admin advance| Simulator
    Simulator --> Scoring[Pure scoring engine]
    Scoring --> Simulator
    Simulator -->|Delivery then checkpoint| Mongo[(MongoDB)]
    API -->|Snapshot and history| Mongo
    Simulator -->|Committed delivery| Hub[WebSocket hub]
    Simulator -->|Committed delivery| Commentary
    Commentary <-->|Outcome and reactions| Groq
    Commentary -->|Save line by match and sequence| Mongo
    Commentary -->|Commentary update| Hub
    Simulator -->|Final delivery| Recap[Innings recap]
    Recap <-->|Verified facts and selections| Groq
    Recap --> Mongo
    Recap -->|Saved summary| Hub
    Simulator -->|Wickets| Push[Web Push sender]
    Push -->|Subscriptions| Mongo
    Push -->|Encrypted notification via push service| Worker[Service worker]
    Worker -->|Offline page and alerts| Browser
    API <-->|Question and intent| Groq
    API -->|Scorecard or delivery aggregation| Mongo
    API -->|Fan picks| Mongo
    Simulator -->|Over or innings ends| Settlement
    Settlement <-->|Read deliveries and score picks| Mongo
    Settlement -->|Standings| Hub
    API -->|Reserve chat slot| Mongo
    API -->|Message text| Filter[Local filter and optional Groq review]
    Filter -->|Approved chat| Mongo
    API -->|Saved chat| Hub
    Hub -->|Read checkpoint and replay| Mongo
    Browser <-->|WebSocket /ws via proxy or direct API origin| Hub
```

Backend features live under `apps/server/src/modules` and frontend features under `apps/web/src/features`. Shared contracts include role names, login and signup schemas, and prediction buckets. The API waits for MongoDB indexes and initializes the demo match before listening. The health endpoint reports process liveness.

## Authentication and roles

Signup normalizes email, strips extra fields and hashes the password with bcrypt at cost 12. A unique index resolves concurrent signups. The user schema defaults to fan. An explicit seed command can insert an admin. The API returns only the ID, name, email and role alongside a signed, one-hour JWT. RTK Query sends the token as a Bearer credential.

The server verifies the signature, algorithm and expiry, then looks up the subject in MongoDB. This adds one read per protected request and makes deletions and role changes effective on the next request. Match scores and history are public. Only admins can trigger an extra delivery.

Redux keeps the session in memory. Reloading the page requires signing in again. Signing out clears the local session and API cache. There is no server-side revocation list.

## MongoDB data model

| Model            | Responsibility and constraints                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| User             | Normalized unique email, display name, hidden password hash and fan or admin role.                                                           |
| Match            | String ID such as `demo`, teams, over limit and a checkpoint with cycle, sequence, innings, score counters, target and current innings card. |
| Ball             | Unique `(matchId, seq)` across all cycles. Stores delivery facts, resulting score, commentary and source.                                    |
| Prediction       | Unique `(matchId, cycle, innings, over, userId)`. Unsettled predictions have no points. Valid awards are 0, 3 and 10.                        |
| Chat             | User reference and message text. History is indexed by match, creation time and ID.                                                          |
| InningsSummary   | One summary with three highlights per match, cycle and innings.                                                                              |
| PushSubscription | One entry per match and endpoint. Subscription keys and endpoints are excluded from default queries.                                         |
| ReactionCache    | Versioned delivery-outcome keys store validated AI reactions and retry metadata. A separate key records the shared 429 cooldown.             |

## Scoring and replay

The simulator chooses a weighted random outcome. The pure function `applyDelivery` takes the prior state and that outcome and returns the next state and one event. It does no I/O. The fixed demo teams rotate five bowlers. The simulation models bowled dismissals, free hits, wides, no-balls, byes and leg-byes. It omits run-outs, reviews, rain adjustments and Super Overs.

- Every delivery increments `seq`. Over indices start at 0 and ball slots run from 1 through 6. Wides and no-balls repeat the slot. A score of 7.4 overs means 46 legal balls. The run rate uses runs × 6 divided by legal balls.
- Ten wickets or 120 legal balls end a T20 innings. A chase also ends when the batting side reaches the target. The following tick starts the next innings or increments `cycle` and starts a new match. The sequence continues across both transitions.
- The timer and admin requests share a single write queue. The writer inserts the ball first and advances the match checkpoint only if its previous sequence still matches. If interrupted between writes, the next tick replays that saved outcome into the checkpoint. This works on standalone MongoDB without a multi-document transaction.
- HTTP replay uses the indexed range `since < seq <= Match.seq` in ascending order. An interrupted write stays hidden until the checkpoint catches up. A client can use the sequence from its last snapshot to retrieve missed deliveries.

## WebSocket handoff

RTK Query loads the demo snapshot once and opens a socket using its sequence. The socket targets the configured public API origin, or the page origin when the setting is absent. Each Express process owns one hub. Both timer and admin deliveries publish after the checkpoint succeeds. The hub serializes each live ball once and sends it to that match's subscribers.

1. Register the socket in the match room before reading the checkpoint. Buffer live frames for this fan during replay.
2. Read the checkpoint and stream the indexed range `since < seq <= checkpoint` from MongoDB in order. The last replayed frame includes the checkpoint's innings card.
3. Drain the buffered frames, skipping sequences already sent. Switch to direct delivery in the same synchronous turn. A gap closes the connection so the client can resume.
4. The client ignores duplicates and reconnects on a gap, disconnect or 12 seconds without a new delivery. It uses its last consecutive sequence and backs off from 500 ms to 10 seconds with jitter. Intermediate replay frames advance the cursor. A complete card refreshes the scoreboard. Leaving the page releases the subscription.

For example, a fan disconnected after 42 can rejoin when the checkpoint is 45. If 46 arrives during the query, the hub sends 43, 44 and 45 before draining 46. If 45 was also buffered, its sequence prevents duplicate delivery.

## Predictions and rankings

The shared `nextPrediction` rule selects a single open over. The innings card remembers the last delivery's over index because the legal ball count cannot distinguish an unopened over from one that started with a wide. The server checks the target inside the simulator's write queue and checks for a persisted first delivery before accepting the authenticated fan's pick. The unique MongoDB index resolves duplicate attempts. Optional cycle matching protects the UI from submitting a pick from an earlier loop.

The sixth legal ball or an innings-ending delivery marks the match checkpoint with `pendingSettlement`. The simulator broadcasts the ball, sums bat runs and extras from the stored over, assigns absolute points to previously unscored picks and voids future picks in a completed innings. It publishes the updated standings and clears the marker. An interrupted settlement retries before the next delivery. A persistent settlement failure will pause that writer until recovery.

The leaderboard groups scored predictions for the current cycle by user, orders by points, exact picks and finally user ID, and joins display names. A scored zero counts as played. A void pick has no award. During replay the hub keeps just the newest board and sends it after the buffered balls. RTK Query refreshes private picks after scoring and reloads both views on connection.

## Fan chat

The endpoint validates a fan token, message and match before reserving a slot. MongoDB atomically checks and appends to a hidden, sorted array of the last five request timestamps on each user. Once the array fills, its oldest entry must be at least ten seconds old for another request to succeed. Tabs and API restarts share that limit. Counting attempts before moderation bounds provider calls per fan.

The local filter checks obvious abuse. With a key configured, Groq reviews the remaining message text using a separate system policy. Only a validated boolean approval permits storage. The chat handler runs independently of the simulator write queue, so moderation latency affects the sender without delaying a delivery. MongoDB stores each approved message with a snapshot of its author's display name. The API broadcasts it to the matching socket room after insertion.

The socket carries chat alongside balls and standings. Chat has an independent MongoDB ID. RTK Query merges the POST receipt, live events and history by ID, ordered by descending creation time then ID. The client refreshes the latest 50 messages on reconnect. A longer outage can leave older messages outside this window. The server retains the underlying match history across demo cycles.

## Commentary and grounded answers

The scoring engine formats a factual line from the final delivery, including any runs capped by a successful chase. It is stored with the ball. A listener on the committed ball event runs independently of the simulator queue. It requests up to four short reactions for each distinct outcome from Groq. The input contains runs, extras, extra type and wicket flag. The worker accepts only short single lines using a vocabulary specific to that outcome. Validated reactions are stored in MongoDB under a versioned key containing those four outcome fields and reused across matches and restarts. Concurrent requests for the same outcome are shared. The worker limits provider calls to two, honors `Retry-After`, persists 429 cooldowns, and uses exponential backoff with jitter. A cursor scans committed pending balls, including during cooldowns so cached outcomes can complete. The provider must eventually become available for uncached outcomes. Groq quota also serves other features and is not centrally reserved for moderation.

After MongoDB saves an enriched line, the hub sends a commentary update to that room. RTK Query patches the corresponding row by sequence without changing the live cursor. History refreshes recover missed updates. The score and replay are independent of the provider, even if it never replies. Older balls without a line still use the original UI description.

Ask reads the match checkpoint once. Common phrases map directly to supported topics. Other eligible questions go to Groq as untrusted text. Only a validated intent can select a predefined calculation. The API never uses model text as an answer or a MongoDB query. It uses the checkpoint for current totals, the exact sequence for last ball and a cycle-scoped aggregation through that sequence for top scorer. Summing batter runs excludes extras and sorting includes tied leaders. An unsupported topic or invalid classification gets a refusal. The classifier can still misunderstand wording, so answers name their scope and the UI offers known questions.

## Phase 9 fan features

After a committed final ball, an asynchronous listener uses the attached innings card while the simulator can move on. The server accepts a restricted sentence containing placeholders and three distinct indices into verified highlights. The final text uses figures from the completed innings. Provider failure selects a local recap. The unique match, cycle and innings index makes writes idempotent. RTK Query merges live summaries with the latest two from HTTP upon connection.

The app stores the last public scorecard and timestamp in local storage. The service worker caches only the fallback HTML and icons. A failed home navigation serves the saved view. Authenticated responses and chat stay outside that cache. Voice recognition supplies editable text to the existing Ask form.

Fan subscriptions are unique per match and browser endpoint. The API validates HTTPS push service hosts and key formats. Wicket events trigger background Web Push with a 60-second TTL, up to eight concurrent sends per wicket and cleanup on 404 or 410. Replay never schedules alerts. Push and summary jobs are in-process and a restart can interrupt pending work. Durable jobs would require a queue or recovery process.

## Operating limits

Run exactly one simulator writer with `SIMULATOR_ENABLED=true` and connect all instances to the same Redis and MongoDB. Other instances use `SIMULATOR_ENABLED=false`. Admin simulation is disabled on those instances. The Redis relay fans out local events to remote hubs and excludes the publishing instance to avoid duplicates. Subscribers disconnect on disruption and reconnect from their last ball sequence. MongoDB remains the replay source. After a lost publication, the publisher retries a resync event until successful and the hub rejects new connections while resync is pending. The integration test simulates the writer's Redis network outage through an isolated TCP proxy, verifies remote disconnect and replay, and leaves Redis running. Redis pub/sub is ephemeral and is not a durable event log. At 100,000 fans, watch outbound bandwidth, event-loop delay, open socket limits and simultaneous replay reads after outages. The 50-client check does not establish that capacity.

The hub pings clients every 20 seconds and disconnects those that miss a pong. Slow subscribers reconnect if their output buffer exceeds 1 MiB or the replay queue exceeds 256 live frames. History grows by roughly 34,560 balls per day. WebSocket replay uses a cursor with batches of 100. HTTP full-history requests still load all matching deliveries into memory.

One in-process queue serializes prediction submissions and deliveries on the writer. Prediction POST requests must be routed to the writer. Secondary instances return 503 for these requests because they cannot enforce the writer's queue. High submission volume could delay the next tick. At scale, coordinate cutoffs across writers and cache a bounded leaderboard with separate personal ranks.

Chat, recaps and commentary use the same Redis relay. The public question endpoint shares provider quota with chat, recaps and commentary. Add deployment-level request limits before exposing it to heavy traffic. Verify a public deployment and its latency through the actual public origin.
