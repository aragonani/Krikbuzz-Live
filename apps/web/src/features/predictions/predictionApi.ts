import type { FanPick, Leaderboard, PickInput } from "@krikbuzz/shared";
import { baseApi } from "@/lib/api/baseApi";

export const predictionApi = baseApi
  .enhanceEndpoints({ addTagTypes: ["Picks", "Standings"] })
  .injectEndpoints({
    endpoints: (build) => ({
      // The cycle is the cache key. The server always selects the current match.
      standings: build.query<Leaderboard, number>({
        query: () => "/matches/demo/leaderboard",
        providesTags: ["Standings"],
        keepUnusedDataFor: 0,
        merge(current, incoming) {
          // A snapshot requested during settlement may finish after the final socket frame.
          if (
            incoming.seq < current.seq ||
            (incoming.seq === current.seq && "type" in current && !("type" in incoming))
          )
            return;
          return incoming;
        },
      }),
      picks: build.query<{ predictions: FanPick[] }, number>({
        query: () => "/matches/demo/predictions",
        providesTags: ["Picks"],
        keepUnusedDataFor: 0,
      }),
      predict: build.mutation<{ prediction: FanPick }, PickInput>({
        query: (body) => ({ url: "/matches/demo/predictions", method: "POST", body }),
        invalidatesTags: ["Picks"],
      }),
    }),
  });
