import type { BallMessage, LiveMatch, Leaderboard } from "@krikbuzz/shared";
import { predictionApi } from "@/features/predictions/predictionApi";
import { baseApi } from "@/lib/api/baseApi";

type Demo = { match: LiveMatch; connected: boolean };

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
            updateCachedData((draft) => {
              draft.connected = true;
            });
          };
          current.onmessage = ({ data }) => {
            const ball: BallMessage | (Leaderboard & { type: "leaderboard" }) = JSON.parse(data);
            if (ball.type === "leaderboard" && ball.matchId === "demo") {
              dispatch(
                predictionApi.util.upsertQueryEntries([
                  { endpointName: "standings", arg: ball.cycle, value: ball },
                ]),
              );
              dispatch(predictionApi.util.invalidateTags(["Picks"]));
              return;
            }
            if (ball.type !== "ball" || ball.matchId !== "demo" || ball.seq <= seq) return;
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
