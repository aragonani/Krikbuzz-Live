import type { Server } from "node:http";
import type {
  BallMessage,
  ChatMessage,
  CommentaryMessage,
  Leaderboard,
  SummaryMessage,
} from "@krikbuzz/shared";
import { WebSocket, WebSocketServer } from "ws";
import { logger } from "../../lib/logger";
import { ballHistory, parseSince } from "../balls/ball.model";
import { Match } from "./match.model";
import { deliveries } from "./simulator";
import { chatEvents } from "../chat/chat.routes";

type Frame = { seq: number; json: string };
type Fan = { socket: WebSocket; seq: number; pending: Frame[] | null; latestBoard?: string };

function send(fan: Fan, frame: Frame) {
  const { socket } = fan;
  if (socket.readyState !== WebSocket.OPEN || frame.seq <= fan.seq) return;
  if (frame.seq !== fan.seq + 1 || socket.bufferedAmount > 1024 * 1024) {
    // Reconnect from the last received sequence instead of dropping a delivery.
    socket.terminate();
    return;
  }
  socket.send(frame.json);
  fan.seq = frame.seq;
}

async function replay(matchId: string, fan: Fan) {
  const match = await Match.findById(matchId).select("seq card").lean();
  if (!match || fan.seq > match.seq) {
    fan.socket.close(1008, match ? "Cursor ahead of match" : "Match not found");
    return;
  }
  // Cap the query at one checkpoint. Live frames arriving during either read
  // are already queued, including possible overlap with this snapshot.
  if (fan.seq < match.seq) {
    const history = ballHistory(matchId, fan.seq, match.seq).cursor({ batchSize: 100 });
    for await (const ball of history) {
      if (fan.socket.readyState !== WebSocket.OPEN) return;
      const json = JSON.stringify(ball.seq === match.seq ? { ...ball, card: match.card } : ball);
      send(fan, { seq: ball.seq, json });
    }
    if (fan.seq !== match.seq) return fan.socket.terminate();
  }
  // No await between draining and joining the live feed.
  for (const frame of fan.pending!) send(fan, frame);
  fan.pending = null;
  if (fan.latestBoard && fan.socket.readyState === WebSocket.OPEN) {
    fan.socket.send(fan.latestBoard);
    delete fan.latestBoard;
  }
}

export function attachMatchHub(
  server: Server,
  relay?: {
    publish: (type: string, payload: unknown) => void;
    isReady: () => boolean;
    subscribe: (
      handler: (type: string, payload: unknown) => void,
      disconnected: () => void,
    ) => () => void;
  },
) {
  const hub = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
  const rooms = new Map<string, Set<Fan>>();
  const awaitingPong = new Set<WebSocket>();

  function broadcast(ball: BallMessage) {
    const room = rooms.get(ball.matchId);
    if (!room) return;
    const frame = { seq: ball.seq, json: JSON.stringify(ball) };
    for (const fan of room) {
      if (!fan.pending) send(fan, frame);
      else if (fan.pending.length < 256) fan.pending.push(frame);
      else fan.socket.terminate();
    }
  }
  function broadcastBoard(board: Leaderboard) {
    const json = JSON.stringify({ type: "leaderboard", ...board });
    for (const fan of rooms.get(board.matchId) ?? []) {
      if (fan.pending) fan.latestBoard = json;
      else if (fan.socket.readyState === WebSocket.OPEN) fan.socket.send(json);
    }
  }
  function broadcastChat(message: ChatMessage) {
    broadcastUpdate({ type: "chat", ...message });
  }
  function broadcastUpdate(
    message: SummaryMessage | CommentaryMessage | (ChatMessage & { type: "chat" }),
  ) {
    const json = JSON.stringify(message);
    for (const { socket } of rooms.get(message.matchId) ?? []) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (socket.bufferedAmount > 1024 * 1024) socket.terminate();
      else socket.send(json);
    }
  }
  const localBall = (ball: BallMessage) => {
    broadcast(ball);
    relay?.publish("ball", ball);
  };
  const localChat = (message: ChatMessage) => {
    broadcastChat(message);
    relay?.publish("chat", message);
  };
  const localCommentary = (message: CommentaryMessage) => {
    broadcastUpdate(message);
    relay?.publish("commentary", message);
  };
  const localSummary = (message: SummaryMessage) => {
    broadcastUpdate(message);
    relay?.publish("summary", message);
  };
  const localBoard = (board: Leaderboard) => {
    broadcastBoard(board);
    relay?.publish("leaderboard", board);
  };
  const stopRelay = relay?.subscribe(
    (type, payload) => {
      if (type === "resync") {
        for (const socket of hub.clients) socket.terminate();
      } else if (type === "ball") broadcast(payload as BallMessage);
      else if (type === "chat") broadcastChat(payload as ChatMessage);
      else if (type === "commentary" || type === "summary")
        broadcastUpdate(payload as CommentaryMessage | SummaryMessage);
      else if (type === "leaderboard") broadcastBoard(payload as Leaderboard);
    },
    () => {
      for (const socket of hub.clients) socket.terminate();
    },
  );
  chatEvents.on("chat", localChat);
  deliveries.on("ball", localBall);
  deliveries.on("commentary", localCommentary);
  deliveries.on("summary", localSummary);
  deliveries.on("leaderboard", localBoard);
  hub.on("connection", (socket, request) => {
    socket.on("error", () => socket.terminate());
    if (relay && !relay.isReady()) {
      socket.close(1013, "Redis unavailable");
      return;
    }
    const params = new URL(request.url!, "http://localhost").searchParams;
    const matchId = params.get("matchId");
    const since = parseSince(params.get("since") ?? undefined);
    if (
      !matchId ||
      since === null ||
      params.getAll("matchId").length !== 1 ||
      params.getAll("since").length > 1
    ) {
      socket.close(1008, "Invalid matchId or since");
      return;
    }
    const room = rooms.get(matchId) ?? new Set<Fan>();
    rooms.set(matchId, room);
    const fan: Fan = { socket, seq: since, pending: [] };
    room.add(fan);
    socket.on("pong", () => awaitingPong.delete(socket));
    socket.once("close", () => {
      awaitingPong.delete(socket);
      room.delete(fan);
      if (!room.size) rooms.delete(matchId);
    });
    void replay(matchId, fan).catch(() => {
      logger.error("WebSocket replay failed");
      socket.close(1011, "Replay failed");
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of hub.clients) {
      if (awaitingPong.has(socket)) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) {
        awaitingPong.add(socket);
        socket.ping();
      }
    }
  }, 20000);
  return () => {
    clearInterval(heartbeat);
    stopRelay?.();
    chatEvents.off("chat", localChat);
    deliveries.off("ball", localBall);
    deliveries.off("commentary", localCommentary);
    deliveries.off("summary", localSummary);
    deliveries.off("leaderboard", localBoard);
    hub.close();
    for (const socket of hub.clients) socket.terminate();
  };
}
