"use client";

import { useEffect, useState, type FormEvent } from "react";
import { chatTextLimit } from "@krikbuzz/shared";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { useDemoQuery } from "@/features/matches/matchApi";
import { chatApi, receiveChat } from "./chatApi";
import { Skeleton, skeletonStyles } from "@/components/Skeleton";
import styles from "@/components/MatchPanel.module.css";
import chat from "./FanChat.module.css";

function Composer({ connected }: { connected: boolean }) {
  const dispatch = useAppDispatch();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const [send, { isLoading }] = chatApi.useSendChatMutation();
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const disabled = !connected || !draft.trim() || isLoading || wait > 0;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setError("");
    const result = await send({ matchId: "demo", text: draft.trim() });
    if (result.data) {
      dispatch(receiveChat(result.data.message));
      setDraft("");
      return;
    }
    const failure = result.error;
    if (failure && "status" in failure) {
      if (failure.status === 429) {
        const body = failure.data as { retryAfter?: number };
        setWait(body?.retryAfter ?? 10);
        return;
      }
      if (failure.status === 422)
        return setError("Please rephrase your message and keep it respectful.");
      if (failure.status === 503) return setError("Moderation is unavailable. Try again shortly.");
      if (failure.status === 400) return setError("Please enter a visible message.");
      if (failure.status === 401) return setError("Sign in again to send messages.");
    }
    setError("Couldn’t confirm your message. Check the chat before retrying.");
  }
  return (
    <form onSubmit={submit}>
      <div className={styles.compose}>
        <input
          aria-label="Chat message"
          placeholder="React to the match…"
          maxLength={chatTextLimit}
          value={draft}
          readOnly={isLoading}
          onChange={(event) => {
            setDraft(event.target.value);
            setError("");
          }}
        />
        <button disabled={disabled}>{isLoading ? "Sending…" : "Send"}</button>
      </div>
      {wait > 0 && <p role="status">Five messages per 10 seconds. Try again in {wait}s.</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

export default function FanChat() {
  const { data: demo } = useDemoQuery();
  const { data, isError, refetch } = chatApi.useChatQuery("demo");
  const user = useAppSelector((state) => state.auth?.user);
  const connected = !!demo?.connected;
  return (
    <section aria-labelledby="chat-title" className={styles.panel}>
      <div className={styles.heading}>
        <h2 id="chat-title">Fan chat</h2>
        <span role="status">{connected ? "Live" : "Connecting…"}</span>
      </div>
      <p>
        Keep it respectful.{" "}
        {data?.moderation === "groq"
          ? "Messages are checked by AI."
          : data?.moderation === "local" && "Basic filter active."}
      </p>
      {!user ? (
        <a href="#account">Sign in to chat →</a>
      ) : user.role === "fan" ? (
        <Composer key={user.id} connected={connected} />
      ) : (
        <p>Only fan accounts can post.</p>
      )}
      {isError && (
        <p role="alert">
          Couldn’t load chat. <button onClick={() => refetch()}>Retry</button>
        </p>
      )}
      {!data && !isError && (
        <div aria-busy="true">
          <span className={skeletonStyles.srOnly} role="status">
            Loading chat…
          </span>
          <div className={skeletonStyles.stack} style={{ gap: 14, marginTop: 12 }}>
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className={skeletonStyles.stack} style={{ gap: 7 }}>
                <div className={skeletonStyles.rowBetween}>
                  <Skeleton width={i % 2 === 0 ? 104 : 84} height={12} />
                  <Skeleton width={38} height={11} />
                </div>
                <Skeleton width={i === 1 ? "74%" : "92%"} height={13} />
              </div>
            ))}
          </div>
        </div>
      )}
      {data?.messages.length === 0 && <p>No messages yet. Start the conversation.</p>}
      <ol
        className={chat.messages}
        aria-label="Chat messages, newest first"
        aria-live="polite"
        aria-relevant="additions"
        tabIndex={0}
      >
        {data?.messages.map((message) => (
          <li key={message.id}>
            <div className={styles.heading}>
              <strong>
                <bdi>{message.name}</bdi>
                {message.userId === user?.id && " (you)"}
              </strong>
              <time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time>
            </div>
            <p dir="auto">{message.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
