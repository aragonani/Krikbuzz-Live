"use client";

import { useState } from "react";
import { baseApi } from "@/lib/api/baseApi";
import panel from "@/components/MatchPanel.module.css";
import styles from "./AskMatch.module.css";
import VoiceQuestion from "./VoiceQuestion";

const { useAskMutation } = baseApi.injectEndpoints({
  endpoints: (build) => ({
    ask: build.mutation<{ answer: string }, string>({
      query: (question) => ({ url: "/matches/demo/ask", method: "POST", body: { question } }),
    }),
  }),
});

const suggestions = [
  ["Top scorer", "Who is the top scorer?"],
  ["Last ball", "What happened on the last ball?"],
  ["Run rate", "What is the run rate?"],
];

export default function AskMatch() {
  const [question, setQuestion] = useState("");
  const [ask, { isLoading, isError, data, originalArgs }] = useAskMutation();

  return (
    <section aria-labelledby="ask-title" className={panel.panel}>
      <div className={panel.heading}>
        <h2 id="ask-title">Ask the match</h2>
      </div>
      <p>Get a snapshot from the recorded deliveries in this match.</p>
      <div className={styles.suggestions}>
        {suggestions.map(([label, text]) => (
          <button
            key={label}
            disabled={isLoading}
            type="button"
            onClick={() => {
              setQuestion(text);
              void ask(text);
            }}
          >
            {label}
          </button>
        ))}
        <VoiceQuestion onText={setQuestion} disabled={isLoading} />
      </div>
      <form
        className={panel.compose}
        onSubmit={(e) => {
          e.preventDefault();
          if (!isLoading && question.trim()) void ask(question.trim());
        }}
      >
        <input
          aria-label="Match question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about the match…"
          maxLength={300}
          readOnly={isLoading}
        />
        <button disabled={isLoading || !question.trim()}>Ask</button>
      </form>
      <div role="status" aria-atomic="true">
        {isLoading ? (
          <p>Checking the scorecard…</p>
        ) : isError ? (
          <p role="alert">Couldn’t check the scorecard. Please try again.</p>
        ) : (
          data && (
            <div className={styles.answer}>
              <p>{originalArgs}</p>
              <strong>{data.answer}</strong>
            </div>
          )
        )}
      </div>
    </section>
  );
}
