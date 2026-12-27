"use client";

import type { BallEvent } from "@krikbuzz/shared";
import { useDemoQuery } from "./matchApi";
import { ballApi } from "./ballApi";
import { Skeleton, skeletonStyles } from "@/components/Skeleton";
import styles from "./BallFeed.module.css";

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
  } = ballApi.useBallsQuery(seq ?? 0, { skip: seq === undefined });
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
      ) : !balls.length && (isFetching || seq === undefined) ? (
        <div aria-busy="true">
          <span className={skeletonStyles.srOnly} role="status">
            Loading deliveries…
          </span>
          <ol className={styles.list} aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <li key={i} className={styles.row}>
                <div className={skeletonStyles.stack} style={{ gap: 6 }}>
                  <Skeleton width={32} height={14} />
                  <Skeleton width={28} height={9} />
                </div>
                <Skeleton width={36} height={36} shape="circle" />
                <div className={skeletonStyles.stack} style={{ gap: 7 }}>
                  <Skeleton width={i % 2 === 0 ? "82%" : "68%"} height={14} />
                  <Skeleton width="52%" height={12} />
                </div>
                <div className={skeletonStyles.stack} style={{ gap: 6, justifyItems: "end" }}>
                  <Skeleton width={38} height={14} />
                  <Skeleton width={30} height={9} />
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : !balls.length ? (
        <p className={styles.empty} role="status">
          The first delivery is on its way.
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
                <strong>{ball.commentary ?? describe(ball)}</strong>
                <span>
                  {ball.bowler} to {ball.batsman}
                  {ball.commentarySource === "groq" && <small aria-label="AI commentary">AI</small>}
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
