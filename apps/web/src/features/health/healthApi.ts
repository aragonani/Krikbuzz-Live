import type { HealthResponse } from "@krikbuzz/shared";
import { baseApi } from "@/lib/api/baseApi";

export const healthApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getHealth: builder.query<HealthResponse, void>({ query: () => "/health" }),
  }),
});

export const { useGetHealthQuery } = healthApi;
