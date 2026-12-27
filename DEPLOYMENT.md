# Deployment guide

The repository includes a container-based **local deployment rehearsal**. It starts one simulator writer, one Next.js process, MongoDB, Redis and an Nginx proxy. The proxy routes HTTP `/api/*` and WebSocket `/ws` to Express and all other requests to Next.js. This is a starting point for an HTTPS deployment, not a public production stack.

## Local rehearsal

Requirements are Docker Desktop with Linux containers and Node.js 20.19 or newer for the 50-client test. From the repository root in PowerShell:

```powershell
$env:JWT_SECRET = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
$env:APP_PORT = "3080"
$env:CLIENT_ORIGIN = "http://localhost:3080"
docker compose up --build -d --wait
```

Visit `http://localhost:3080`. With the application running, test the proxy and live feed:

```powershell
Invoke-RestMethod http://localhost:3080/api/health
Invoke-RestMethod http://localhost:3080/api/ready
npm run test:ws -- http://localhost:3080
```

The 50-client test checks consecutive live balls, latency and reconnect replay. It assumes synchronized clocks between the app and the test. Local Redis is internal to this Compose project and does not conflict with a Redis container on the host. The project uses a named MongoDB volume. The default MongoDB and Redis services do **not** enable authentication and their ports are not published to the host. Use this configuration only in a trusted local environment.

Stop the containers without removing the database volume:

```powershell
docker compose stop
```

To start them again with the same accounts and signing key, set the same JWT_SECRET in the shell and run `docker compose up -d --wait`. A different JWT secret invalidates existing tokens. Store any development or production secret outside the repository. The example above generates a new key for a new PowerShell session.

`docker compose down` removes this project's containers and network while preserving the MongoDB volume. Removing the volume deletes the test data. The deployment rehearsal does not configure Groq or push by default. Optional variables can be provided through the shell or your secret manager.

## Public deployment preparation

Use a hosting provider that supports long-running Node.js servers, WebSocket upgrades and scheduled, continuously running processes. This project has not yet been deployed and has no public live link.

1. Use a managed MongoDB with authentication, backups, restricted network access and a persistent database. Configure `MONGODB_URI` at runtime. Use a private or authenticated Redis with `REDIS_URL`.
2. Run exactly one simulator writer with `SIMULATOR_ENABLED=true`. Configure any additional API processes as `false` and connect them to the same database and Redis. The app does not provide automatic leader election or writer failover. Route prediction POSTs and admin simulation requests to the writer. Secondary instances return 503 for those writes.
3. Supply a unique random `JWT_SECRET` of at least 32 characters to every API instance through the hosting provider's secret manager. Set `CLIENT_ORIGIN` to the public HTTPS origin. Never commit secrets or put them in Docker build arguments.
4. Optionally configure `GROQ_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and a valid public HTTPS or `mailto:` `VAPID_SUBJECT`. Groq outages or limits can leave commentary pending. Push notifications require HTTPS and supported browsers.
5. Put a TLS-terminating gateway in front of the app. Preserve WebSocket upgrades for `/ws`, allow long-lived connections and route `/api/*` to the API and other requests to the web app. The included proxy listens on plain HTTP and binds only to localhost in Compose. Next.js resolves `API_ORIGIN` for its rewrites at build time. The included Nginx proxy directly handles both API and WebSocket routes.
6. Add edge rate limits, log and monitor errors, use a secret scanner on the public repository and history, and validate a fresh deployment in an incognito window. The current proxy is for a local rehearsal and does not implement TLS, distributed abuse protection or traffic-based autoscaling.
7. Exercise sign-up, login, predictions, chat, Ask, sequence replay, mobile layout and the live 50-client test through the **public origin**. Validate push and voice on supported devices. Use HTTPS and synchronize clocks when checking latency. The local 50-client result is not a capacity guarantee for 100,000 fans.

Health checks have distinct meanings. `GET /api/health` is process liveness and retains the required `{"status":"ok"}` response. `GET /api/ready` returns 503 when the driver's MongoDB connection state or the configured Redis relay reports unavailable. It does not actively probe MongoDB on every request or verify Groq and notification providers. The Compose API healthcheck uses readiness. Monitoring should also alert on stalled sequences and dependency failures.

The services can be built separately from the same Dockerfile with targets `api` and `web`. The current runtime images include the installed development dependencies for simplicity. Docker build context excludes Git metadata, environment files, local build output and node_modules. Never bake credentials into an image.

## Known limits

- Redis pub/sub is ephemeral. MongoDB provides ball replay, while reconnect behavior refreshes other data where supported. The tests simulate an interruption of the writer's Redis connections, not every outage or network partition.
- The public Ask endpoint needs deployment-level rate limiting. The local chat filter without Groq is incomplete and AI moderation returns 503 on provider failures.
- Commentary uses an immediate factual line and retries AI enrichment. It cannot guarantee AI output during an indefinite provider outage or if the backlog exceeds provider throughput.
- Offline access shows the last stored scorecard, not a live score. Voice support is browser dependent. Push delivery to a physical device still requires validation for the chosen hosting and browser.
- The API's HTTP history endpoint currently loads matching deliveries into memory. The demo continuously writes data, so plan retention, capacity monitoring, backup and restore.
