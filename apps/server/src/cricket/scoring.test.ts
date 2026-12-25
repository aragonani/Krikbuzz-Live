import assert from "node:assert/strict";
import { test } from "node:test";
import { applyDelivery, scoreboard, type State } from "./scoring";

const start: State = {
  _id: "demo",
  teamA: "India",
  teamB: "Australia",
  oversPerInnings: 20,
  seq: 0,
  cycle: 1,
  innings: 1,
  runs: 0,
  wickets: 0,
  legalBalls: 0,
};
const dot = { runs: 0, extras: 0, isWicket: false };
const wicket = { ...dot, isWicket: true };
const wide = { ...dot, extras: 1, extraType: "wide" } as const;

function play(initial: State, ...runs: number[]) {
  return runs.reduce<State>((state, runs) => applyDelivery(state, { ...dot, runs }).state, initial);
}

test("odd runs rotate strike, the sixth legal ball changes ends and bowlers", () => {
  const afterSingle = play(start, 1);
  const sixth = applyDelivery(play(afterSingle, 4, 6, 0, 2), { ...dot, runs: 1 });
  assert.equal(sixth.event.ball, 6);
  assert.equal(sixth.event.score.overs, "1.0");
  assert.equal(sixth.event.score.runRate, 14);
  assert.deepEqual(sixth.state.card.batters[1], {
    name: "Shubman Gill",
    runs: 13,
    balls: 5,
    fours: 1,
    sixes: 1,
    out: false,
  });
  const seventh = applyDelivery(sixth.state, dot);
  assert.equal(seventh.event.batsman, sixth.event.batsman);
  assert.notEqual(seventh.event.bowler, sixth.event.bowler);
  assert.equal(seventh.event.over, 1);
  assert.equal(seventh.event.score.runRate, 12);
  assert.deepEqual(seventh.state.card.recent, ["4", "6", "0", "2", "1", "0"]);
  assert.deepEqual(afterSingle.card?.recent, ["1"]);
});

test("extras affect the right totals, free hits survive wides and illegal balls repeat the slot", () => {
  const nb = applyDelivery(start, { ...dot, extraType: "no-ball", extras: 1, runs: 4 });
  const wd = applyDelivery(nb.state, wide);
  assert.equal(wd.event.score.runRate, 0);
  assert.equal(wd.state.card.freeHit, true);
  assert.throws(() => applyDelivery(wd.state, wicket));
  const bye = applyDelivery(wd.state, { ...dot, extraType: "bye", extras: 1 });
  assert.equal(bye.event.ball, 1);
  assert.equal(bye.state.card.freeHit, false);
  const leg = applyDelivery(bye.state, { ...dot, extraType: "leg-bye", extras: 2 });
  assert.equal(leg.event.batsman, "Shubman Gill");
  assert.equal(leg.state.runs, 9);
  assert.equal(leg.state.legalBalls, 2);
  assert.equal(leg.state.card.extras, 5);
  assert.equal(leg.state.card.bowlers[0].runs, 6);
  assert.equal(leg.state.card.batters[0].balls, 2);
  assert.equal(leg.state.card.batters[0].runs, 4);
  assert.equal(leg.state.card.partnershipRuns, 9);
  assert.equal(leg.state.card.partnershipBalls, 2);
  assert.throws(() => applyDelivery(start, { ...wide, isWicket: true }));
  assert.throws(() => applyDelivery(start, { ...dot, runs: -1 }));
});

test("a wicket at over end puts the surviving batter on strike and resets the partnership", () => {
  const { state } = applyDelivery(play(start, 2, 2, 0, 0, 0), wicket);
  assert.equal(state.card.batters[0].out, true);
  assert.equal(state.card.bowlers[0].wickets, 1);
  assert.equal(state.card.partnershipRuns, 0);
  assert.equal(state.card.striker, 1);
  assert.equal(state.card.nonStriker, 2);
});

test("ten wickets set a target, a wide can win, and the sequence survives restart", () => {
  let state = start;
  for (let n = 0; n < 10; n++) state = applyDelivery(state, wicket).state;
  assert.equal(scoreboard(state).inningsComplete, true);
  assert.equal(state.card?.batters.length, 11);
  const chase = applyDelivery(state, wide);
  assert.equal(chase.event.innings, 2);
  assert.equal(chase.event.score.target, 1);
  assert.equal(chase.event.score.battingTeam, "Australia");
  assert.equal(chase.event.score.result, "Australia won by 10 wickets");
  const next = applyDelivery(chase.state, dot);
  assert.equal(next.event.seq, 12);
  assert.equal(next.event.cycle, 2);
  assert.equal(next.event.innings, 1);
  assert.equal(next.event.score.target, null);
  assert.deepEqual(next.state.card.recent, ["0"]);
});

test("chases use remaining legal balls and distinguish a tie, defence and winning boundary", () => {
  const first = play({ ...start, oversPerInnings: 1 }, 4, 0, 0, 0, 0, 0);
  const second = play(first, 0);
  assert.equal(scoreboard(second).requiredRunRate, 6);
  assert.equal(scoreboard(second).ballsLeft, 5);
  assert.equal(scoreboard(play(second, 0, 0, 0, 0, 4)).result, "Match tied");
  assert.equal(scoreboard(play(second, 0, 0, 0, 0, 3)).result, "India won by 1 run");
  const win = scoreboard(play(second, 6));
  assert.equal(win.runs, 6);
  assert.equal(win.runsNeeded, 0);
  assert.equal(win.requiredRunRate, null);
  assert.equal(win.result, "Australia won by 10 wickets");
  const level = play(second, 4);
  assert.equal(play(level, 3).runs, 5);
  const winningPenalty = applyDelivery(level, { ...dot, extraType: "no-ball", extras: 1, runs: 4 });
  assert.equal(winningPenalty.event.runs, 0);
  assert.equal(winningPenalty.state.runs, 5);
});
