import type { Delivery } from "@krikbuzz/shared";

// The scoring engine only simulates bowled dismissals.
export function deliveryLine({ isWicket, extraType, extras, runs }: Delivery) {
  if (isWicket) return "Bowled!";
  if (extraType === "no-ball") return runs ? `No-ball plus ${runs} off the bat.` : "No-ball.";
  if (extraType) return `${extras} ${extraType}${extras === 1 ? "" : "s"}.`;
  if (runs === 0) return "Dot ball.";
  if (runs === 1) return "A single.";
  if (runs === 4) return "Four!";
  if (runs === 6) return "Six!";
  return `${runs} runs.`;
}
