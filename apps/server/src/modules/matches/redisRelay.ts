import { randomUUID } from "node:crypto";
import { createClient } from "redis";
import { logger } from "../../lib/logger";

export async function createRelay(url: string, channel = "krikbuzz:events") {
  const id = randomUUID();
  const pub = createClient({ url, disableOfflineQueue: true }),
    sub = createClient({ url, disableOfflineQueue: true });
  let handler: (type: string, payload: unknown) => void = () => {};
  let disconnected = () => {};
  let subscribed = false;
  let healthy = false;
  let lostPublication = false;
  let syncing = false;
  let closed = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;

  function markLost() {
    lostPublication = true;
    generation++;
    disconnected();
    scheduleResync();
  }

  function scheduleResync() {
    if (closed || syncing || retryTimer || !lostPublication || !pub.isReady) return;
    const attempt = generation;
    syncing = true;
    void pub
      .publish(channel, JSON.stringify({ origin: id, type: "resync", payload: { matchId: "*" } }))
      .then(() => {
        if (generation === attempt) lostPublication = false;
      })
      .catch(() => {})
      .finally(() => {
        syncing = false;
        if (!closed && lostPublication && pub.isReady) {
          retryTimer = setTimeout(() => {
            retryTimer = undefined;
            scheduleResync();
          }, 1000);
        }
      });
  }
  pub.on("error", () => {
    logger.error("Redis publisher unavailable");
    disconnected();
  });
  pub.on("reconnecting", () => {
    healthy = false;
    markLost();
  });
  pub.on("ready", () => {
    healthy = sub.isReady && subscribed;
    scheduleResync();
  });
  sub.on("error", () => {
    logger.error("Redis subscriber unavailable");
    if (subscribed) disconnected();
  });
  sub.on("reconnecting", () => {
    healthy = false;
    if (subscribed) disconnected();
  });
  sub.on("ready", () => {
    healthy = pub.isReady && subscribed;
  });
  await Promise.all([pub.connect(), sub.connect()]);
  await sub.subscribe(channel, (message) => {
    try {
      const frame = JSON.parse(message);
      if (
        frame.origin !== id &&
        typeof frame.type === "string" &&
        frame.payload &&
        typeof frame.payload.matchId === "string"
      )
        handler(frame.type, frame.payload);
    } catch {
      logger.warn("Invalid Redis event");
    }
  });
  subscribed = true;
  healthy = pub.isReady && sub.isReady;
  return {
    publish(type: string, payload: unknown) {
      if (!pub.isReady) {
        markLost();
        return;
      }
      void pub.publish(channel, JSON.stringify({ origin: id, type, payload })).catch(() => {
        markLost();
      });
    },
    isReady() {
      return healthy && !lostPublication && pub.isReady && sub.isReady;
    },
    subscribe(onEvent: typeof handler, onDisconnect: typeof disconnected) {
      handler = onEvent;
      disconnected = onDisconnect;
      return () => {
        handler = () => {};
        disconnected = () => {};
      };
    },
    async close() {
      closed = true;
      clearTimeout(retryTimer);
      await Promise.allSettled([pub.close(), sub.close()]);
    },
  };
}
