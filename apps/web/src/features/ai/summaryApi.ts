import type { SummaryMessage } from "@krikbuzz/shared";
import { baseApi } from "@/lib/api/baseApi";

export const summaryApi = baseApi.enhanceEndpoints({ addTagTypes: ["Summaries"] }).injectEndpoints({
  endpoints: (build) => ({
    summaries: build.query<{ summaries: SummaryMessage[] }, void>({
      query: () => "/matches/demo/summaries",
      providesTags: ["Summaries"],
      merge(current, incoming) {
        const byInnings = new Map(
          [...current.summaries, ...incoming.summaries].map((s) => [s.cycle + "-" + s.innings, s]),
        );
        current.summaries = [...byInnings.values()]
          .sort((a, b) => b.cycle - a.cycle || b.innings - a.innings)
          .slice(0, 2);
      },
    }),
  }),
});
