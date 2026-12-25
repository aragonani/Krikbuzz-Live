"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { sessionSeconds } from "@krikbuzz/shared";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { baseApi } from "@/lib/api/baseApi";
import { signedIn, signedOut } from "./authSlice";
import { useAuthenticateMutation } from "./authApi";

export default function AccountPanel() {
  const [signup, setSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const user = useAppSelector((state) => state.auth?.user);
  const dispatch = useAppDispatch();
  const [authenticate, { isLoading, reset }] = useAuthenticateMutation();

  const signOut = useCallback(() => {
    dispatch(signedOut());
    dispatch(baseApi.util.resetApiState());
  }, [dispatch]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      signOut();
      setMessage("Your session expired. Sign in again to continue.");
    }, sessionSeconds * 1000);
    return () => clearTimeout(timer);
  }, [user, signOut]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const login = { email: String(data.get("email")), password: String(data.get("password")) };
    setMessage("");
    const result = await authenticate(
      signup ? { ...login, name: String(data.get("name")) } : login,
    );
    if (result.data) {
      dispatch(signedIn(result.data));
      setShowPassword(false);
      setSignup(false);
      reset();
      return;
    }
    const detail = result.error && "data" in result.error && result.error.data;
    setMessage(
      detail && typeof detail === "object" && "error" in detail && typeof detail.error === "string"
        ? detail.error
        : "Couldn’t reach Krikbuzz. Please try again.",
    );
  }

  if (user)
    return (
      <section className="account" aria-label="Your account">
        <p className="eyebrow">{user.role === "admin" ? "ADMIN" : "FAN"} ACCOUNT</p>
        <h2>Welcome, {user.name}</h2>
        <p>{user.email}</p>
        <p role="status">You’re signed in. The match centre is coming soon.</p>
        <button className="primary" onClick={signOut}>
          Sign out
        </button>
      </section>
    );

  return (
    <section className="account" aria-labelledby="account-title">
      <h2 id="account-title">{signup ? "Create account" : "Sign in"}</h2>
      <p>{signup ? "Join Krikbuzz Live as a fan." : "Welcome back to Krikbuzz Live."}</p>
      <form method="post" onSubmit={submit} key={String(signup)}>
        {signup && (
          <label>
            Display name
            <input
              name="name"
              autoComplete="nickname"
              placeholder="Your name"
              maxLength={60}
              required
            />
          </label>
        )}
        <label>
          Email address
          <input
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            maxLength={254}
          />
        </label>
        <label htmlFor="password">Password</label>
        <div className="password">
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            name="password"
            required
            autoComplete={signup ? "new-password" : "current-password"}
            placeholder={signup ? "At least 8 characters" : "Enter your password"}
            minLength={signup ? 8 : 1}
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        {message && <p role="alert">{message}</p>}
        <button className="primary" disabled={isLoading}>
          {isLoading ? "Please wait…" : signup ? "Create account" : "Sign in"}
          <span aria-hidden="true">→</span>
        </button>
      </form>
      <div className="switch">
        {signup ? "Already a fan?" : "New to Krikbuzz?"}{" "}
        <button
          disabled={isLoading}
          onClick={() => {
            setSignup(!signup);
            setMessage("");
            setShowPassword(false);
          }}
        >
          {signup ? "Sign in" : "Create account"}
        </button>
      </div>
    </section>
  );
}
