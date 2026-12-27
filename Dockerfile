FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --no-audit --no-fund

FROM dependencies AS build
COPY . .
# The proxy routes /api and /ws directly. This is the Next.js fallback origin.
ARG API_ORIGIN=http://api:4000
ENV API_ORIGIN=${API_ORIGIN}
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app /app
USER node

FROM runtime AS api
EXPOSE 4000
CMD ["npm", "run", "start", "-w", "@krikbuzz/server"]

FROM runtime AS web
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "@krikbuzz/web", "--", "-H", "0.0.0.0", "-p", "3000"]
