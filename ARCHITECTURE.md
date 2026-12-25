# Architecture

The monorepo contains Next.js and Express applications plus a shared contracts package. The browser loads the Next.js application, which forwards HTTP requests under `/api` to an Express server. The Express server connects to MongoDB before accepting requests. Redux Toolkit creates a store per provider instance, and RTK Query provides the client API layer.

```mermaid
flowchart LR
    Browser --> Next[Next.js application]
    Next -->|HTTP /api| API[Express API]
    Timer[2.5 second timer] --> Simulator
    API -->|Admin advance| Simulator
    Simulator --> Scoring[Pure scoring engine]
    Scoring --> Simulator
    Simulator -->|Delivery then checkpoint| Mongo[(MongoDB)]
    API -->|Snapshot and history| Mongo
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
| Ball             | Unique `(matchId, seq)` across all cycles. Stores runs off the bat, extras, legality, batter, bowler and the score after the delivery.       |
| Prediction       | Unique `(matchId, cycle, innings, over, userId)`. Unsettled predictions have no points. Valid awards are 0, 3 and 10.                        |
| Chat             | User reference and message text. History is indexed by match, creation time and ID.                                                          |
| InningsSummary   | One summary with three highlights per match, cycle and innings.                                                                              |
| PushSubscription | One entry per match and endpoint. Subscription keys and endpoints are excluded from default queries.                                         |

## Scoring and replay

The simulator chooses a weighted random outcome. The pure function `applyDelivery` takes the prior state and that outcome and returns the next state and one event. It does no I/O. The fixed demo teams rotate five bowlers. The simulation models bowled dismissals, free hits, wides, no-balls, byes and leg-byes. It omits run-outs, reviews, rain adjustments and Super Overs.

- Every delivery increments `seq`. Over indices start at 0 and ball slots run from 1 through 6. Wides and no-balls repeat the slot. A score of 7.4 overs means 46 legal balls. The run rate uses runs × 6 divided by legal balls.
- Ten wickets or 120 legal balls end a T20 innings. A chase also ends when the batting side reaches the target. The following tick starts the next innings or increments `cycle` and starts a new match. The sequence continues across both transitions.
- The timer and admin requests share a single write queue. The writer inserts the ball first and advances the match checkpoint only if its previous sequence still matches. If interrupted between writes, the next tick replays that saved outcome into the checkpoint. This works on standalone MongoDB without a multi-document transaction.
- HTTP replay uses the indexed range `since < seq <= Match.seq` in ascending order. An interrupted write stays hidden until the checkpoint catches up. A client can use the sequence from its last snapshot to retrieve missed deliveries.

## Operating limits

Run one simulator process. Multiple timers would accelerate the match. A scaled deployment needs a single writer and fan-out across hubs. At 100,000 open tabs an 800 ms polling interval would attempt roughly 125,000 requests per second. WebSocket delivery is the next phase. History grows by roughly 34,560 balls per day, so clients should keep their cursor. Full-history requests currently load the entire result into memory.

Prediction deadlines, settlement, chat, notifications, AI and WebSocket replay are pending. This build has not been deployed or load tested.
