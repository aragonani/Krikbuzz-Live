"use client";
import panel from "@/components/MatchPanel.module.css";
import { summaryApi } from "./summaryApi";
export default function InningsRecap() {
  const { data, isError, refetch } = summaryApi.useSummariesQuery();
  if (!data?.summaries.length && !isError) return null;
  return (
    <section className={panel.panel} aria-labelledby="recap-title">
      <div className={panel.heading}>
        <h2 id="recap-title">Innings recap</h2>
      </div>
      {isError && (
        <p role="alert">
          Couldn’t refresh recaps. <button onClick={() => refetch()}>Retry</button>
        </p>
      )}
      {data?.summaries.map((s, i) => (
        <details key={s.cycle + "-" + s.innings} open={i === 0}>
          <summary>
            Match {s.cycle} · Innings {s.innings}
            {s.source === "groq" ? " · AI highlights" : ""}
          </summary>
          <p>{s.summary}</p>
          <ul>
            {s.highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
