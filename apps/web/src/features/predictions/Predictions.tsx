"use client";

import { useState } from "react";
import {
  nextPrediction,
  predictionBuckets,
  type PickInput,
  type PickTarget,
} from "@krikbuzz/shared";
import { useAppSelector } from "@/lib/hooks";
import { useDemoQuery } from "@/features/matches/matchApi";
import { predictionApi } from "./predictionApi";
import { Skeleton, skeletonStyles } from "@/components/Skeleton";
import styles from "./Predictions.module.css";

function PickForm({ target, connected }: { target: PickTarget; connected: boolean }) {
  const [bucket, select] = useState<PickInput["bucket"]>();
  const [predict, { data, isLoading, error }] = predictionApi.usePredictMutation();
  if (data) return <p role="status">Locked in · {data.prediction.bucket} runs</p>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (bucket && !isLoading && connected) void predict({ ...target, bucket });
      }}
    >
      <div className={styles.options} role="group" aria-label="Predicted runs">
        {predictionBuckets.map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={value === bucket}
            disabled={isLoading}
            onClick={() => select(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <button className={styles.submit} disabled={!bucket || isLoading || !connected}>
        {isLoading ? "Saving…" : connected ? "Lock in prediction" : "Reconnecting…"}
      </button>
      {error && (
        <p role="alert">
          {"status" in error && error.status === 409
            ? "This pick is closed. Check your picks below."
            : "Couldn’t save your pick. Please try again."}
        </p>
      )}
    </form>
  );
}

function Leaderboard({ cycle, userId }: { cycle: number; userId?: string }) {
  const { currentData, isError, refetch } = predictionApi.useStandingsQuery(cycle);
  const rows = currentData?.leaderboard;
  const rank = rows?.findIndex((row) => row.userId === userId) ?? -1;
  return (
    <section className={styles.board} aria-labelledby="standings-title">
      <h2 id="standings-title">Leaderboard</h2>
      {isError ? (
        <p role="alert">
          Couldn’t load standings. <button onClick={() => refetch()}>Retry</button>
        </p>
      ) : !rows ? (
        <div aria-busy="true">
          <span className={skeletonStyles.srOnly} role="status">
            Loading standings…
          </span>
          <div className={skeletonStyles.stack} style={{ gap: 10, marginTop: 8 }}>
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className={skeletonStyles.rowBetween}>
                <Skeleton width="52%" height={13} />
                <Skeleton width="26%" height={13} />
              </div>
            ))}
          </div>
        </div>
      ) : !rows.length ? (
        <p>Scores appear after the first predicted over ends.</p>
      ) : (
        <>
          <p role="status">
            {rank >= 0
              ? `You’re #${rank + 1} of ${rows.length} · ${rows[rank].points} pts`
              : "Ranked by points, then exact picks"}
          </p>
          <div className={styles.scroll}>
            <table aria-label="This match’s rankings">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Fan</th>
                  <th>Exact</th>
                  <th>Pts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.userId} className={rank === i ? styles.me : undefined}>
                    <td>{i + 1}</td>
                    <th scope="row">
                      {row.name}
                      {rank === i && " (you)"}
                    </th>
                    <td>
                      {row.correct}/{row.played}
                    </td>
                    <td>{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export default function Predictions() {
  const { data } = useDemoQuery();
  const user = useAppSelector((state) => state.auth?.user);
  const picks = predictionApi.usePicksQuery(data?.match.cycle ?? 0, {
    skip: !data || user?.role !== "fan",
  });
  if (!data)
    return (
      <div className={styles.panel} aria-label="Loading predictions" aria-busy="true">
        <span className={skeletonStyles.srOnly} role="status">
          Loading predictions…
        </span>
        <div className={skeletonStyles.stack} style={{ gap: 12 }}>
          <Skeleton width={150} height={11} shape="pill" />
          <Skeleton width="66%" height={24} />
          <Skeleton width="90%" height={13} />
          <Skeleton width="100%" height={42} />
        </div>
        <div className={styles.board}>
          <Skeleton width={110} height={18} style={{ marginBottom: 12 }} />
          <div className={skeletonStyles.stack} style={{ gap: 10 }}>
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className={skeletonStyles.rowBetween}>
                <Skeleton width="50%" height={13} />
                <Skeleton width="24%" height={13} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  const { match, connected } = data;
  const target = nextPrediction(match);
  const history = picks.currentData?.predictions ?? [];
  const saved = history.find(
    (pick) =>
      pick.cycle === target?.cycle && pick.innings === target.innings && pick.over === target.over,
  );
  return (
    <div className={styles.panel}>
      <section aria-labelledby="predict-title">
        <p className={styles.label}>NEXT OVER · MATCH {target?.cycle ?? match.cycle}</p>
        <h2 id="predict-title">Predict the runs</h2>
        {target && (
          <p>
            <strong>
              {target.innings === 1 ? match.teamA : match.teamB} · Over {target.over + 1}
            </strong>
          </p>
        )}
        <p>10 pts for the right range, 3 for a neighbouring range. One pick per over.</p>
        {!user ? (
          <a className={styles.submit} href="#account">
            Sign in to predict
          </a>
        ) : user.role !== "fan" ? (
          <p>Only fan accounts can predict.</p>
        ) : !target ? (
          <p role="status">Waiting for the live score…</p>
        ) : picks.isError ? (
          <p role="alert">
            Couldn’t load picks. <button onClick={() => picks.refetch()}>Retry</button>
          </p>
        ) : !picks.currentData ? (
          <div aria-busy="true">
            <span className={skeletonStyles.srOnly} role="status">
              Loading your picks…
            </span>
            <div className={skeletonStyles.stack} style={{ gap: 10, marginTop: 8 }}>
              <Skeleton width="100%" height={36} />
              <Skeleton width="68%" height={13} />
            </div>
          </div>
        ) : saved ? (
          <p role="status">Locked in · {saved.bucket} runs</p>
        ) : (
          <PickForm
            key={[target.cycle, target.innings, target.over].join("-")}
            target={target}
            connected={connected}
          />
        )}
        {history.length > 0 && (
          <div className={styles.results}>
            <h3>Your latest picks</h3>
            {history.slice(0, 3).map((pick) => (
              <p key={[pick.cycle, pick.innings, pick.over].join("-")}>
                <span>
                  {pick.innings === 1 ? match.teamA : match.teamB} · Ov {pick.over + 1} ·{" "}
                  {pick.bucket}
                </span>
                <strong>
                  {pick.voided
                    ? "Voided"
                    : pick.points === undefined
                      ? "Pending"
                      : `${pick.actualRuns} runs · +${pick.points} pts`}
                </strong>
              </p>
            ))}
          </div>
        )}
      </section>
      <Leaderboard cycle={match.cycle} userId={user?.id} />
    </div>
  );
}
