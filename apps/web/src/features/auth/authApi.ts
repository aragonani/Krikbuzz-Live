import type { AuthResponse, Login, Signup } from "@krikbuzz/shared";
import { baseApi } from "@/lib/api/baseApi";

export const { useAuthenticateMutation } = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    authenticate: builder.mutation<AuthResponse, Login | Signup>({
      query: (body) => ({
        url: "name" in body ? "/auth/signup" : "/auth/login",
        method: "POST",
        body,
      }),
    }),
  }),
});
