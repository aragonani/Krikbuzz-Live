"use client";

import type { LiveMatch } from "@krikbuzz/shared";
import { useEffect } from "react";
import { useDemoQuery } from "./matchApi";
import { Skeleton, skeletonStyles } from "@/components/Skeleton";
import styles from "./LiveScore.module.css";

function matchSituation(match: LiveMatch) {
  if (match.result) return match.result;
  if (match.inningsComplete) return `${match.bowlingTeam} need ${match.runs + 1} to win`;
  if (match.target !== null)
    return `Target ${match.target} · Need ${match.runsNeeded} from ${match.ballsLeft} balls`;
  return `Partnership ${match.card.partnershipRuns} (${match.card.partnershipBalls})`;
}

export default function LiveScore() {
  const { data, isLoading, error, isFetching, refetch } = useDemoQuery();
  const match = data?.match;
  useEffect(() => {
    if (!match) return;
    try {
      localStorage.setItem("krikbuzz-score-v1", JSON.stringify({ match, savedAt: Date.now() }));
    } catch {
      /* The live score still works with browser storage disabled. */
    }
  }, [match]);
  useEffect(() => {
    if (match || isFetching) return;
    const retry = setTimeout(refetch, 2500);
    return () => clearTimeout(retry);
  }, [match, isFetching, refetch]);
  if (!match) {
    const statusText = isLoading
      ? "Loading live score…"
      : error && "status" in error && error.status === 404
        ? "Waiting for the demo match…"
        : "Waking up live match server…";
    return (
      <section aria-label="Loading live match" aria-busy="true" className={styles.board}>
        <div className="eyebrow">
          <Skeleton width={210} height={12} shape="pill" />
        </div>
        <div style={{ margin: "14px 0 24px" }}>
          <Skeleton width="72%" height={42} />
        </div>
        <div className={styles.score}>
          <div className={skeletonStyles.stack}>
            <Skeleton width={130} height={16} />
            <div className={skeletonStyles.inlineRow} style={{ marginTop: 4 }}>
              <Skeleton width={150} height={58} />
              <Skeleton width={82} height={18} />
            </div>
            <Skeleton width={200} height={14} />
            <Skeleton width={240} height={16} />
          </div>
        </div>
        <div className={styles.recent}>
          <Skeleton width={56} height={14} />
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} width={32} height={32} shape="circle" />
          ))}
        </div>
        <div className={skeletonStyles.stack} style={{ padding: "8px 0 12px" }}>
          <div className={skeletonStyles.rowBetween} style={{ paddingBottom: 8, borderBottom: "1px solid #30443c" }}>
            <Skeleton width="38%" height={13} />
            <Skeleton width="42%" height={13} />
          </div>
          <div className={skeletonStyles.rowBetween} style={{ padding: "6px 0", borderBottom: "1px solid #30443c" }}>
            <Skeleton width="44%" height={14} />
            <Skeleton width="42%" height={14} />
          </div>
          <div className={skeletonStyles.rowBetween} style={{ padding: "6px 0", borderBottom: "1px solid #30443c" }}>
            <Skeleton width="36%" height={14} />
            <Skeleton width="42%" height={14} />
          </div>
        </div>
        <div className={styles.bowling}>
          <Skeleton width={180} height={14} />
          <Skeleton width={88} height={14} style={{ marginLeft: "auto" }} />
        </div>
        <p role="status" className={skeletonStyles.statusNote}>
          {statusText}
        </p>
      </section>
    );
  }
  const { card, inningsComplete } = match;
  const bowler = card.bowlers.find((b) => b.name === card.lastBowler);
  return (
    <section aria-labelledby="match" className={styles.board}>
      <p className="eyebrow">
        <span aria-hidden="true">●</span> {data.connected ? "LIVE DEMO" : "RECONNECTING"} · T
        {match.oversPerInnings} · {match.innings === 1 ? "1ST" : "2ND"} INNINGS
      </p>
      <h1 id="match">
        {match.teamA} <span>vs</span> {match.teamB}
      </h1>
      <div className={styles.score}>
        <svg className={styles.delivery} viewBox="170 0 310 158" aria-hidden="true">
          <defs>
            <radialGradient id="leather" cx=".32" cy=".24" r=".78">
              <stop stopColor="#ff9b77" />
              <stop offset=".36" stopColor="#f44f40" />
              <stop offset=".82" stopColor="#b0212a" />
              <stop offset="1" stopColor="#701a26" />
            </radialGradient>
            <linearGradient id="trail">
              <stop stopColor="#adeaa2" stopOpacity="0" />
              <stop offset="1" stopColor="#adeaa2" />
            </linearGradient>
          </defs>
          <g fill="none" stroke="url(#trail)">
            <path d="M0 132 Q131 31 214 135 Q282 55 398 54" strokeWidth="2" />
            <path d="M174 152 Q272 86 372 83 M192 129 Q270 44 356 36 M252 84 Q305 42 391 30" />
            <ellipse cx="209" cy="137" rx="44" ry="4" />
          </g>
          <g transform="translate(395 65) rotate(-34)">
            <circle r="54" fill="url(#leather)" />
            <g stroke="#ffe5c9" fill="none">
              <path d="M0 -54 Q-38 0 0 54" strokeWidth="2" />
              <path
                d="M-5 -53 Q-44 0 -5 53 M5 -53 Q-32 0 5 53"
                strokeWidth="3"
                strokeDasharray="1.5 3"
              />
              <path d="M-10 -52 Q-49 0 -10 52 M10 -52 Q-25 0 10 52" strokeDasharray="2 3" />
            </g>
          </g>
        </svg>
        <strong>{match.battingTeam}</strong>
        <div aria-live="polite" aria-atomic="true">
          <b>
            {match.runs}/{match.wickets}
          </b>{" "}
          {match.overs} overs
        </div>
        <p>
          Run rate <strong>{match.runRate.toFixed(2)}</strong>
          {match.requiredRunRate !== null && (
            <>
              {" "}
              · Required <strong>{match.requiredRunRate.toFixed(2)}</strong>
            </>
          )}
        </p>
        <strong>{matchSituation(match)}</strong>
      </div>
      <div className={styles.recent}>
        <span>Last six</span>
        {card.recent.length === 0 && "Awaiting first ball"}
        {card.recent.map((label, index) => (
          <b key={match.seq - card.recent.length + index} data-ball={label}>
            {label}
          </b>
        ))}
        {card.freeHit && !inningsComplete && <strong>Free hit</strong>}
      </div>
      <table className={styles.batting}>
        <thead>
          <tr>
            <th>Batting</th>
            <th>Runs</th>
            <th>Balls</th>
            <th>4s</th>
            <th>6s</th>
          </tr>
        </thead>
        <tbody>
          {card.batters.map((batter, i) =>
            batter.out ? null : (
              <tr key={batter.name}>
                <th scope="row">
                  {batter.name}{" "}
                  {i === card.striker && !inningsComplete && (
                    <span aria-label="on strike" role="img">
                      ✦
                    </span>
                  )}
                </th>
                <td>{batter.runs}</td>
                <td>{batter.balls}</td>
                <td>{batter.fours}</td>
                <td>{batter.sixes}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
      {bowler && (
        <div className={styles.bowling}>
          <span>Bowling</span> {bowler.name}{" "}
          <strong>
            {bowler.wickets}/{bowler.runs} ({Math.floor(bowler.legalBalls / 6)}.
            {bowler.legalBalls % 6})
          </strong>
        </div>
      )}
    </section>
  );
}
