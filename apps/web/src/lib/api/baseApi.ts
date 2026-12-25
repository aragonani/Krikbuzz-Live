import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { RootState } from "@/lib/store";

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: fetchBaseQuery({
    baseUrl: "/api",
    prepareHeaders(headers, { getState }) {
      const token = (getState() as RootState).auth?.token;
      if (token) headers.set("Authorization", "Bearer " + token);
      return headers;
    },
  }),
  endpoints: () => ({}),
});
