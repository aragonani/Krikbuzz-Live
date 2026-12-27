import type { BallEvent } from "@krikbuzz/shared";
import { baseApi } from "@/lib/api/baseApi";

export const ballApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    balls: build.query<{ balls: BallEvent[] }, number>({
      // Keep seq as the cache key even while the first 20 deliveries share since=0.
      query: (seq) => `/matches/demo/balls?since=${Math.max(0, seq - 20)}`,
      keepUnusedDataFor: 0,
    }),
  }),
});
