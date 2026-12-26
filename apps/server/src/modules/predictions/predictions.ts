import {
  predictionBuckets,
  type BallEvent,
  type Leaderboard,
  type PickInput,
} from "@krikbuzz/shared";
import { Ball } from "../balls/ball.model";
import { Prediction } from "./prediction.model";

export function pointsFor(bucket: PickInput["bucket"], runs: number) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  const distance = Math.abs(predictionBuckets.indexOf(bucket) - actual);
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

export async function standings(matchId: string, cycle: number, seq: number): Promise<Leaderboard> {
  const leaderboard = await Prediction.aggregate<Leaderboard["leaderboard"][number]>([
    { $match: { matchId, cycle, points: { $exists: true } } },
    {
      $group: {
        _id: "$userId",
        points: { $sum: "$points" },
        correct: { $sum: { $cond: [{ $eq: ["$points", 10] }, 1, 0] } },
        played: { $sum: 1 },
      },
    },
    { $sort: { points: -1, correct: -1, _id: 1 } },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "user" } },
    {
      $project: {
        _id: 0,
        userId: { $toString: "$_id" },
        name: { $ifNull: [{ $first: "$user.name" }, "Former fan"] },
        points: 1,
        correct: 1,
        played: 1,
      },
    },
  ]);
  return { matchId, cycle, seq, leaderboard };
}

export async function settleOver(
  event: Pick<BallEvent, "matchId" | "cycle" | "innings" | "over" | "seq" | "score">,
) {
  const { matchId, cycle, innings, over, seq } = event;
  const scope = { matchId, cycle, innings };
  if (
    !(await Prediction.exists({
      ...scope,
      over: event.score.inningsComplete ? { $gte: over } : over,
    }))
  )
    return;

  const balls = await Ball.find({ ...scope, over, seq: { $lte: seq } })
    .select("runs extras")
    .lean();
  const actualRuns = balls.reduce((sum, ball) => sum + ball.runs + ball.extras, 0);
  // Set absolute awards so retrying after an interrupted write cannot add points twice.
  await Prediction.bulkWrite(
    predictionBuckets.map((bucket) => ({
      updateMany: {
        filter: { ...scope, over, bucket, points: { $exists: false } },
        update: { $set: { actualRuns, points: pointsFor(bucket, actualRuns) } },
      },
    })),
  );
  if (event.score.inningsComplete) {
    await Prediction.updateMany({ ...scope, over: { $gt: over } }, { $set: { voided: true } });
  }
  return standings(matchId, cycle, seq);
}
