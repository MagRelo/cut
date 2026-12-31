import { remainingRoundPlan } from "./genericProjection.js";

export const GOLF_FORM_PRIOR = 0.25;
export const GOLF_FORM_K = 72;
export const GOLF_FORM_MULTIPLIER = 200;
export const GOLF_PICK_FLOOR_HOLES = 10;
export const GOLF_MIN_ELIGIBLE_GOLFERS = 4;
export const GOLF_LINEUP_CAP = 5;
export const GOLF_STARTING_FORM = 50;

export type GolfEntryPickSnapshot = {
  eventParticipantId: string;
  holesFinished: number;
  stableford: number;
};

export type GolfEntrySnapshot = {
  picks: GolfEntryPickSnapshot[];
};

export type GolfEntryScore = {
  score: number;
  holes: number;
  points: number;
  rankedPph: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function roundHoles(scoreData: unknown, round: number): Record<string, unknown> | null {
  const data = asRecord(scoreData);
  const roundData = asRecord(data?.[`r${round}`]);
  return asRecord(roundData?.holes);
}

function leaderboardPosition(scoreData: unknown): string {
  const data = asRecord(scoreData);
  return typeof data?.leaderboardPosition === "string"
    ? data.leaderboardPosition.toUpperCase()
    : "";
}

export function golfHolesFinished(scoreData: unknown): number {
  let finished = 0;
  for (let round = 1; round <= 4; round++) {
    const holes = roundHoles(scoreData, round);
    const stableford = Array.isArray(holes?.stableford) ? holes.stableford : [];
    for (const value of stableford) {
      if (typeof value === "number") finished += 1;
    }
  }
  return finished;
}

export function golfStablefordTotal(scoreData: unknown): number {
  let total = 0;
  for (let round = 1; round <= 4; round++) {
    const holes = roundHoles(scoreData, round);
    const stableford = Array.isArray(holes?.stableford) ? holes.stableford : [];
    for (const value of stableford) {
      if (typeof value === "number") total += value;
    }
  }
  return total;
}

const ELIMINATED_POSITIONS = new Set(["CUT", "WD", "DQ", "MDF"]);

export function golfHolesRemaining(
  scoreData: unknown,
  currentPeriod: number | null | undefined,
): number {
  const position = leaderboardPosition(scoreData);
  if (ELIMINATED_POSITIONS.has(position)) return 0;
  const period =
    typeof currentPeriod === "number" && currentPeriod >= 1 && currentPeriod <= 4
      ? currentPeriod
      : 1;
  const plans = remainingRoundPlan(scoreData, period);
  return plans.reduce((sum, plan) => sum + plan.pars.length, 0);
}

export function snapshotGolfEntry(
  picks: Array<{ eventParticipantId: string; scoreData: unknown }>,
): GolfEntrySnapshot {
  return {
    picks: picks.map((pick) => ({
      eventParticipantId: pick.eventParticipantId,
      holesFinished: golfHolesFinished(pick.scoreData),
      stableford: golfStablefordTotal(pick.scoreData),
    })),
  };
}

export function scoreGolfEntry(
  picks: Array<{ eventParticipantId: string; scoreData: unknown }>,
  snapshot: GolfEntrySnapshot | null | undefined,
): GolfEntryScore {
  const snapById = new Map(
    (snapshot?.picks ?? []).map((pick) => [pick.eventParticipantId, pick]),
  );
  let holes = 0;
  let points = 0;
  for (const pick of picks) {
    const snap = snapById.get(pick.eventParticipantId);
    const finished = golfHolesFinished(pick.scoreData);
    const stableford = golfStablefordTotal(pick.scoreData);
    const startHoles = snap?.holesFinished ?? 0;
    const startPoints = snap?.stableford ?? 0;
    holes += Math.max(0, finished - startHoles);
    points += stableford - startPoints;
  }
  const rankedPph = (points + GOLF_FORM_PRIOR * GOLF_FORM_K) / (holes + GOLF_FORM_K);
  return {
    score: Math.round(GOLF_FORM_MULTIPLIER * rankedPph),
    holes,
    points,
    rankedPph,
  };
}

export function startingGolfEntryScore(): GolfEntryScore {
  return scoreGolfEntry([], { picks: [] });
}
