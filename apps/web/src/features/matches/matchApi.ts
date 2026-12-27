import type {
  BallMessage,
  ChatMessage,
  CommentaryMessage,
  LiveMatch,
  Leaderboard,
  SummaryMessage,
} from "@krikbuzz/shared";
import { ballApi } from "./ballApi";
import { summaryApi } from "@/features/ai/summaryApi";
import { chatApi, receiveChat } from "@/features/chat/chatApi";
import { predictionApi } from "@/features/predictions/predictionApi";
import { baseApi } from "@/lib/api/baseApi";

type Demo = { match: LiveMatch; connected: boolean };
type MatchFrame =
  | BallMessage
  | CommentaryMessage
  | SummaryMessage
  | (Leaderboard & { type: "leaderboard" })
  | (ChatMessage & { type: "chat" });

export const { useDemoQuery } = baseApi.injectEndpoints({
  endpoints: (build) => ({
    demo: build.query<Demo, void>({
      async queryFn(_, _api, _options, fetch) {
        const result = await fetch("/matches");
        if (result.error) return { error: result.error };
        const { matches } = result.data as { matches: LiveMatch[] };
        const match = matches.find((m) => m.id === "demo");
        if (!match) return { error: { status: 404, data: "Waiting for the demo match" } };
        return { data: { match, connected: false } };
      },
      keepUnusedDataFor: 0,
      async onCacheEntryAdded(
        _,
        { cacheDataLoaded, cacheEntryRemoved, updateCachedData, dispatch },
      ) {
        const initial = await cacheDataLoaded.catch(() => null);
        if (!initial) return;
        let seq = initial.data.match.seq;
        let cancel: () => void;
        let delay = 500;

        function connect() {
          const url = new URL("/ws", window.location.href);
          url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
          url.searchParams.set("matchId", "demo");
          url.searchParams.set("since", String(seq));
          const current = new WebSocket(url);
          // A lost mobile connection can stop delivering balls without a close event.
          let timer = setTimeout(reconnect, 12000);
          cancel = () => {
            clearTimeout(timer);
            current.onopen = current.onmessage = current.onclose = null;
            current.close();
          };
          function reconnect() {
            cancel();
            updateCachedData((draft) => {
              draft.connected = false;
            });
            timer = setTimeout(connect, delay + Math.random() * 250);
            delay = Math.min(10000, delay * 2);
          }
          current.onclose = reconnect;
          current.onopen = () => {
            dispatch(predictionApi.util.invalidateTags(["Picks", "Standings"]));
            dispatch(chatApi.util.invalidateTags(["Chat"]));
            dispatch(summaryApi.util.invalidateTags(["Summaries"]));
            updateCachedData((draft) => {
              draft.connected = true;
            });
          };
          current.onmessage = ({ data }) => {
            const frame: MatchFrame = JSON.parse(data);
            if (frame.matchId !== "demo") return;
            if (frame.type === "summary") {
              dispatch(
                summaryApi.util.upsertQueryEntries([
                  { endpointName: "summaries", arg: undefined, value: { summaries: [frame] } },
                ]),
              );
              return;
            }
            if (frame.type === "commentary") {
              dispatch(
                ballApi.util.updateQueryData("balls", seq, ({ balls }) => {
                  const ball = balls.find((b) => b.seq === frame.seq);
                  if (ball) {
                    ball.commentary = frame.commentary;
                    ball.commentarySource = "groq";
                  }
                }),
              );
              return;
            }
            if (frame.type === "chat") {
              dispatch(receiveChat(frame));
              return;
            }
            if (frame.type === "leaderboard") {
              dispatch(
                predictionApi.util.upsertQueryEntries([
                  { endpointName: "standings", arg: frame.cycle, value: frame },
                ]),
              );
              dispatch(predictionApi.util.invalidateTags(["Picks"]));
              return;
            }
            const ball = frame;
            if (ball.type !== "ball" || ball.seq <= seq) return;
            if (ball.seq !== seq + 1) {
              reconnect();
              return;
            }
            seq = ball.seq;
            delay = 500;
            clearTimeout(timer);
            timer = setTimeout(reconnect, 12000);
            // Older replay frames contain scores only. The last one restores the whole card.
            if (!ball.card) return;
            updateCachedData(({ match }) => {
              Object.assign(match, ball.score, {
                seq,
                cycle: ball.cycle,
                innings: ball.innings,
                card: ball.card,
              });
            });
          };
        }
        connect();
        await cacheEntryRemoved;
        cancel!();
      },
    }),
  }),
});
