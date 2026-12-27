"use client";

import type { BallEvent } from "@krikbuzz/shared";
import { baseApi } from "@/lib/api/baseApi";
import { useDemoQuery } from "./matchApi";
import styles from "./BallFeed.module.css";

const { useBallsQuery } = baseApi.injectEndpoints({
  endpoints: (build) => ({
    balls: build.query<{ balls: BallEvent[] }, number>({
      // Keep seq as the cache key even while the first 20 deliveries share since=0.
      query: (seq) => `/matches/demo/balls?since=${Math.max(0, seq - 20)}`,
      keepUnusedDataFor: 0,
    }),
  }),
});

function describe(ball: BallEvent) {
  if (ball.isWicket) return "Wicket";
  if (ball.extraType === "wide") return `${ball.extras} wide${ball.extras === 1 ? "" : "s"}`;
  if (ball.extraType === "no-ball")
    return `No-ball${ball.runs ? ` · ${ball.runs} off the bat` : ""}`;
  if (ball.extraType === "bye" || ball.extraType === "leg-bye")
    return `${ball.extras} ${ball.extraType}${ball.extras === 1 ? "" : "s"}`;
  return ball.runs === 0 ? "Dot ball" : `${ball.runs} run${ball.runs === 1 ? "" : "s"}`;
}

export default function BallFeed() {
  const { data } = useDemoQuery();
  const seq = data?.match.seq;
  const {
    data: previousData,
    currentData,
    isFetching,
    isError,
    refetch,
  } = useBallsQuery(seq ?? 0, { skip: seq === undefined });
  const balls = (currentData ?? previousData)?.balls.slice().reverse() ?? [];
  return (
    <section className={styles.feed} aria-labelledby="feed-title">
      <div className={styles.heading}>
        <div>
          <p>THE LATEST ACTION</p>
          <h2 id="feed-title">
            Ball by ball<span>.</span>
          </h2>
        </div>
        <span className={styles.counter}>LAST 20</span>
      </div>
      {isError ? (
        <div className={styles.empty} role="alert">
          Couldn’t load deliveries.{" "}
          <button type="button" onClick={() => refetch()}>
            Try again
          </button>
        </div>
      ) : !balls.length ? (
        <p className={styles.empty} role="status">
          {isFetching || seq === undefined
            ? "Loading deliveries…"
            : "The first delivery is on its way."}
        </p>
      ) : (
        <ol className={styles.list} aria-label="Recent deliveries, newest first">
          {balls.map((ball) => (
            <li key={ball.seq} className={styles.row}>
              <div className={styles.over}>
                <strong>
                  {ball.over}.{ball.ball}
                </strong>
                <span>OVER</span>
              </div>
              <div className={styles.marker} data-wicket={ball.isWicket}>
                {ball.isWicket
                  ? "W"
                  : ball.extraType === "wide"
                    ? "Wd"
                    : ball.extraType === "no-ball"
                      ? "Nb"
                      : ball.runs + ball.extras}
              </div>
              <div className={styles.detail}>
                <strong>{describe(ball)}</strong>
                <span>
                  {ball.bowler} to {ball.batsman}
                </span>
              </div>
              <div className={styles.total}>
                {ball.score.runs}/{ball.score.wickets}
                <span>INN {ball.innings}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className={styles.foot}>Showing the latest deliveries · Newest first</p>
    </section>
  );
}
