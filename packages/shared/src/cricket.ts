export type Batter = {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
};

export type Bowler = { name: string; runs: number; legalBalls: number; wickets: number };

export type InningsCard = {
  batters: Batter[];
  bowlers: Bowler[];
  lastBowler: string | null;
  lastOver?: number;
  striker: number;
  nonStriker: number;
  partnershipRuns: number;
  partnershipBalls: number;
  extras: number;
  freeHit: boolean;
  recent: string[];
};

export type Score = {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  battingTeam: string;
  bowlingTeam: string;
  target: number | null;
  runsNeeded: number | null;
  ballsLeft: number;
  requiredRunRate: number | null;
  inningsComplete: boolean;
  result: string | null;
};

export type LiveMatch = Score & {
  id: string;
  teamA: string;
  teamB: string;
  oversPerInnings: number;
  seq: number;
  cycle: number;
  innings: number;
  card: InningsCard;
};

export type Delivery = {
  runs: number;
  extras: number;
  extraType?: "wide" | "no-ball" | "bye" | "leg-bye" | null;
  isWicket: boolean;
};

export type BallEvent = Delivery & {
  type: "ball";
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ball: number;
  batsman: string;
  bowler: string;
  isLegal: boolean;
  score: Score;
  commentary?: string;
  commentarySource?: "local" | "groq";
};

export type CommentaryMessage = {
  type: "commentary";
  matchId: string;
  seq: number;
  commentary: string;
};

// Live deliveries and the last replayed delivery also carry the current innings card.
export type BallMessage = BallEvent & { createdAt: string; card?: InningsCard };

export type SummaryMessage = {
  type: "summary";
  matchId: string;
  cycle: number;
  innings: number;
  summary: string;
  highlights: string[];
  source: "groq" | "local";
};
