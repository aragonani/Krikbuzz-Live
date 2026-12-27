import type { BallEvent, Batter, Delivery, InningsCard, LiveMatch, Score } from "@krikbuzz/shared";
import { deliveryLine } from "./deliveryLine";

// Fixed demo XIs. The last five players rotate through the overs.
const teams: Record<string, string[]> = {
  India: [
    "Rohit Sharma",
    "Shubman Gill",
    "Virat Kohli",
    "Suryakumar Yadav",
    "Rishabh Pant",
    "Hardik Pandya",
    "Ravindra Jadeja",
    "Axar Patel",
    "Kuldeep Yadav",
    "Jasprit Bumrah",
    "Arshdeep Singh",
  ],
  Australia: [
    "Travis Head",
    "David Warner",
    "Mitchell Marsh",
    "Glenn Maxwell",
    "Matthew Wade",
    "Tim David",
    "Marcus Stoinis",
    "Pat Cummins",
    "Mitchell Starc",
    "Adam Zampa",
    "Josh Hazlewood",
  ],
};

export type State = Pick<
  LiveMatch,
  | "teamA"
  | "teamB"
  | "oversPerInnings"
  | "seq"
  | "cycle"
  | "innings"
  | "runs"
  | "wickets"
  | "legalBalls"
> & {
  _id: string;
  target?: number | null;
  card?: InningsCard | null;
};

function newCard(): InningsCard {
  return {
    batters: [],
    bowlers: [],
    lastBowler: null,
    striker: 0,
    nonStriker: 1,
    extras: 0,
    partnershipRuns: 0,
    partnershipBalls: 0,
    freeHit: false,
    recent: [],
  };
}

function score(state: State): Score {
  const { innings, teamA, teamB, legalBalls, oversPerInnings, runs, wickets } = state;
  const target = state.target ?? null;
  const ballsLeft = oversPerInnings * 6 - legalBalls;
  const runsNeeded = target === null ? null : Math.max(0, target - runs);
  const inningsComplete = wickets === 10 || ballsLeft === 0 || runsNeeded === 0;
  let result = null;
  if (inningsComplete && target !== null) {
    const margin = target - 1 - runs;
    if (margin === 0) result = "Match tied";
    else if (margin > 0) result = teamA + " won by " + margin + (margin === 1 ? " run" : " runs");
    else result = teamB + " won by " + (10 - wickets) + (wickets === 9 ? " wicket" : " wickets");
  }
  return {
    runs,
    wickets,
    legalBalls,
    target,
    runsNeeded,
    ballsLeft,
    inningsComplete,
    result,
    battingTeam: innings === 1 ? teamA : teamB,
    bowlingTeam: innings === 1 ? teamB : teamA,
    overs: Math.floor(legalBalls / 6) + "." + (legalBalls % 6),
    runRate: legalBalls ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0,
    requiredRunRate:
      runsNeeded !== null && !inningsComplete
        ? Number(((runsNeeded * 6) / ballsLeft).toFixed(2))
        : null,
  };
}

export function scoreboard(state: State): LiveMatch {
  const { _id: id, teamA, teamB, oversPerInnings, seq, cycle, innings } = state;
  return {
    id,
    teamA,
    teamB,
    oversPerInnings,
    seq,
    cycle,
    innings,
    ...score(state),
    card: state.card ?? newCard(),
  };
}

function batter(team: string, index: number): Batter {
  const name = teams[team]?.[index] ?? team + " " + (index + 1);
  return { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
}

// Keep the final delivery visible until the following tick starts the next innings or cycle.
export function applyDelivery(previous: State, delivery: Delivery) {
  const starting = score(previous).inningsComplete;
  const card = starting || !previous.card ? newCard() : structuredClone(previous.card);
  const state = { ...previous, card };
  if (starting) {
    const restart = previous.innings === 2;
    state.cycle += Number(restart);
    state.innings = restart ? 1 : 2;
    state.target = restart ? null : previous.runs + 1;
    state.runs = state.legalBalls = state.wickets = 0;
  }

  const { battingTeam, bowlingTeam } = score(state);
  const over = Math.floor(state.legalBalls / 6);
  const ball = (state.legalBalls % 6) + 1;
  const { extras, extraType, isWicket } = delivery;
  let { runs } = delivery;
  const wide = extraType === "wide";
  const noBall = extraType === "no-ball";
  const isLegal = !wide && !noBall;
  if (
    !Number.isSafeInteger(runs) ||
    !Number.isSafeInteger(extras) ||
    runs < 0 ||
    extras < 0 ||
    (extraType ? extras === 0 : extras !== 0) ||
    (extraType && !noBall && runs) ||
    (noBall && extras !== 1)
  )
    throw new Error("Invalid delivery runs");
  if (isWicket && (!isLegal || card.freeHit || runs || extras))
    throw new Error("Invalid bowled dismissal");

  // A chase ends on the winning run. A winning boundary still counts in full.
  if (state.target != null) {
    const needed = state.target - state.runs - extras;
    if (needed <= 0) runs = 0;
    else if (runs < 4) runs = Math.min(runs, needed);
  }

  const striker = (card.batters[card.striker] ??= batter(battingTeam, card.striker));
  card.batters[card.nonStriker] ??= batter(battingTeam, card.nonStriker);
  const bowlerIndex = over % 5;
  const bowler = (card.bowlers[bowlerIndex] ??= {
    name: teams[bowlingTeam]?.[10 - bowlerIndex] ?? bowlingTeam + " " + (11 - bowlerIndex),
    legalBalls: 0,
    wickets: 0,
    runs: 0,
  });
  state.seq++;
  card.lastBowler = bowler.name;
  card.lastOver = over;
  state.runs += runs + extras;
  state.legalBalls += Number(isLegal);
  card.extras += extras;
  card.freeHit = noBall || (card.freeHit && wide);
  striker.runs += runs;
  striker.balls += Number(!wide);
  striker.fours += Number(runs === 4);
  striker.sixes += Number(runs === 6);
  bowler.runs += runs + (wide || noBall ? extras : 0);
  bowler.legalBalls += Number(isLegal);

  if (isWicket) {
    striker.out = true;
    bowler.wickets++;
    state.wickets++;
    card.partnershipRuns = card.partnershipBalls = 0;
    if (state.wickets < 10 && state.legalBalls < state.oversPerInnings * 6) {
      card.striker = card.batters.push(batter(battingTeam, state.wickets + 1)) - 1;
    }
  } else {
    card.partnershipRuns += runs + extras;
    card.partnershipBalls += Number(isLegal);
    // The automatic one-run penalty never changes ends.
    const crossed = (runs + extras - Number(!isLegal)) % 2 === 1;
    if (crossed) [card.striker, card.nonStriker] = [card.nonStriker, card.striker];
  }
  if (isLegal && ball === 6) [card.striker, card.nonStriker] = [card.nonStriker, card.striker];

  const suffix = { wide: "Wd", "no-ball": "Nb", bye: "B", "leg-bye": "Lb" };
  card.recent.push(isWicket ? "W" : String(runs + extras) + (extraType ? suffix[extraType] : ""));
  card.recent = card.recent.slice(-6);
  const event: BallEvent = {
    runs,
    extras,
    ...(extraType && { extraType }),
    isWicket,
    type: "ball",
    matchId: state._id,
    seq: state.seq,
    innings: state.innings,
    cycle: state.cycle,
    over,
    ball,
    batsman: striker.name,
    bowler: bowler.name,
    isLegal,
    score: score(state),
    commentary: deliveryLine({ runs, extras, extraType, isWicket }),
    commentarySource: "local",
  };
  return { state, event };
}
