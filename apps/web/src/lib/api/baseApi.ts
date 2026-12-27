import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { RootState } from "@/lib/store";

const apiOrigin = process.env.NEXT_PUBLIC_API_ORIGIN?.trim().replace(/\/+$/, "");

export function buildWsUrl(path: string): URL {
  const base = apiOrigin || window.location.href;
  const url = new URL(path, base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url;
}

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: fetchBaseQuery({
    baseUrl: apiOrigin ? `${apiOrigin}/api` : "/api",
    prepareHeaders(headers, { getState }) {
      const token = (getState() as RootState).auth?.token;
      if (token) headers.set("Authorization", "Bearer " + token);
      return headers;
    },
  }),
  endpoints: () => ({}),
});
