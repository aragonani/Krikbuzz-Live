import { configureStore } from "@reduxjs/toolkit";
import { baseApi } from "@/lib/api/baseApi";
import auth from "@/features/auth/authSlice";

export const makeStore = () =>
  configureStore({
    reducer: { auth, [baseApi.reducerPath]: baseApi.reducer },
    devTools: false,
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(baseApi.middleware),
  });
export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
