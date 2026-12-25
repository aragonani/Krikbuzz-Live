import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { AuthResponse } from "@krikbuzz/shared";

const authSlice = createSlice({
  name: "auth",
  initialState: null as AuthResponse | null,
  reducers: {
    signedIn: (_, action: PayloadAction<AuthResponse>) => action.payload,
    signedOut: () => null,
  },
});

export const { signedIn, signedOut } = authSlice.actions;
export default authSlice.reducer;
