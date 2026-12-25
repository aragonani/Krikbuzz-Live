# Architecture

The monorepo contains Next.js and Express applications plus a shared contracts package. The browser loads the Next.js application, which forwards HTTP requests under `/api` to an Express server. The Express server connects to MongoDB before accepting requests. Redux Toolkit creates a store per provider instance, and RTK Query provides the client API layer.

```mermaid
flowchart LR
    Browser --> Next[Next.js application]
    Next -->|HTTP /api| API[Express API]
    API --> Mongo[(MongoDB)]
```

Backend features live under `apps/server/src/modules` and frontend features under `apps/web/src/features`. Shared contracts include role names, login and signup schemas, and prediction buckets. The API waits for MongoDB indexes and initializes the demo match before listening. The health endpoint reports process liveness.

## Authentication and roles

Signup normalizes email, strips extra fields and hashes the password with bcrypt at cost 12. A unique index resolves concurrent signups. The user schema defaults to fan. An explicit seed command can insert an admin. The API returns only the ID, name, email and role alongside a signed, one-hour JWT. RTK Query sends the token as a Bearer credential.

The server verifies the signature, algorithm and expiry, then looks up the subject in MongoDB. This adds one read per protected request and makes deletions and role changes effective on the next request. The public match list needs no account. Only admins can record a simulation request. Repeated requests update one timestamp on the match. The simulator is a later phase.

Redux keeps the session in memory. Reloading the page requires signing in again. Signing out clears the local session and API cache. There is no server-side revocation list.

## MongoDB data model

| Model            | Responsibility and constraints                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| User             | Normalized unique email, display name, hidden password hash and fan or admin role.                                    |
| Match            | String ID such as `demo`, teams, over limit, cycle, sequence, innings and score counters.                             |
| Ball             | Unique `(matchId, seq)` across all cycles. Runs off the bat and extras are separate. Legality is stored per delivery. |
| Prediction       | Unique `(matchId, cycle, innings, over, userId)`. Unsettled predictions have no points. Valid awards are 0, 3 and 10. |
| Chat             | User reference and message text. History is indexed by match, creation time and ID.                                   |
| InningsSummary   | One summary with three highlights per match, cycle and innings.                                                       |
| PushSubscription | One entry per match and endpoint. Subscription keys and endpoints are excluded from default queries.                  |

Indexes prevent duplicate deliveries and predictions. The scoring engine will assign sequence numbers and advance cycles. Prediction deadlines, settlement, chat, notifications, AI and WebSocket replay are still pending. This build has not been deployed or load tested.
