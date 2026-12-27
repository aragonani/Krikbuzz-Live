"use client";
import { useEffect, useState } from "react";
import { baseApi } from "@/lib/api/baseApi";
import { useAppSelector } from "@/lib/hooks";
import panel from "@/components/MatchPanel.module.css";

const { usePushKeyQuery, useUpdateSubscriptionMutation } = baseApi.injectEndpoints({
  endpoints: (build) => ({
    pushKey: build.query<{ publicKey: string | null }, void>({ query: () => "/matches/push-key" }),
    updateSubscription: build.mutation<
      void,
      { method: "POST" | "DELETE"; body: PushSubscriptionJSON }
    >({
      query: ({ method, body }) => ({ url: "/matches/demo/subscriptions", method, body }),
    }),
  }),
});

export default function WicketAlerts() {
  const fan = useAppSelector((s) => s.auth?.user.role === "fan");
  const { data, isError } = usePushKeyQuery();
  const [update] = useUpdateSubscriptionMutation();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    // The same worker serves the saved score even on devices without Web Push.
    async function prepare() {
      if (!("serviceWorker" in navigator))
        return setMessage(
          "Offline scores and alerts require a compatible browser on HTTPS or localhost.",
        );
      await navigator.serviceWorker.register("/sw.js");
      const worker = await navigator.serviceWorker.ready;
      if (!worker.pushManager || !("Notification" in window))
        return setMessage("This browser doesn’t support wicket alerts.");
      setEnabled(Boolean(await worker.pushManager.getSubscription()));
      setRegistration(worker);
    }
    void prepare().catch(() =>
      setMessage("Couldn’t prepare offline scores or alerts. Reload to retry."),
    );
  }, []);

  async function toggle() {
    if (!registration || busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (enabled) {
        const sub = await registration.pushManager.getSubscription();
        if (sub) {
          if (fan) await update({ method: "DELETE", body: { endpoint: sub.endpoint } });
          await sub.unsubscribe();
        }
        setEnabled(false);
      } else if (data?.publicKey && fan) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted")
          return setMessage(
            "Allow notifications in your browser settings to receive wicket alerts.",
          );
        const sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: data.publicKey,
        });
        try {
          await update({ method: "POST", body: sub.toJSON() }).unwrap();
        } catch (error) {
          await sub.unsubscribe();
          throw error;
        }
        setEnabled(true);
      }
    } catch {
      setMessage("Couldn’t update alerts. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={panel.panel} aria-labelledby="wickets-title">
      <div className={panel.heading}>
        <h2 id="wickets-title">Wicket alerts</h2>
        {(enabled || (registration && data?.publicKey && fan)) && (
          <button type="button" aria-pressed={enabled} disabled={busy} onClick={toggle}>
            {busy ? "Updating…" : enabled ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>
      <p role="status">
        {message ||
          (enabled ? (
            "On for this device, even after signing out."
          ) : isError ? (
            "Couldn’t check alert availability."
          ) : data?.publicKey === null ? (
            "Alerts are unavailable for this demo."
          ) : !registration || !data ? (
            "Checking availability…"
          ) : fan ? (
            "Get a notification when a wicket falls."
          ) : (
            <a href="#account">Sign in as a fan to enable alerts →</a>
          ))}
      </p>
    </section>
  );
}
