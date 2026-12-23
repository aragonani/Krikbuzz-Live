# Architecture

The monorepo contains Next.js and Express applications plus a shared contracts package. The browser loads the Next.js application, which forwards HTTP requests under `/api` to an Express server. The Express server connects to MongoDB before accepting requests. Redux Toolkit creates a store per provider instance, and RTK Query provides the client API layer.

```mermaid
flowchart LR
    Browser --> Next[Next.js application]
    Next -->|HTTP /api| API[Express API]
    API --> Mongo[(MongoDB)]
```

Backend features live under `apps/server/src/modules` and frontend features under `apps/web/src/features`. The shared package owns contracts used by both applications. Add modules when implementing a feature. Database setup, middleware and logging are common infrastructure. The health endpoint reports process liveness. Authentication, match storage, the simulator, WebSockets, prediction locking and AI are future work. This design has not yet been deployed or load tested.
