import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireSportModule } from "../../sports/registry.js";
import { getParticipantIdsFromLineup } from "../../utils/lineupValidation.js";

export const CONTEST_LINEUP_CAP = 5;

export type RecordContestEntryInput = {
  contestId: string;
  lineupId: string;
  userId: string;
  entryId: string | null;
};

export type RecordContestEntryResult =
  | { ok: true }
  | { ok: false; status: 400; error: string };

export async function checkContestJoinEligibility(input: {
  contestId: string;
  lineupId: string;
  userId: string;
}): Promise<RecordContestEntryResult> {
  const contest = await prisma.contest.findUnique({
    where: { id: input.contestId },
    select: {
      id: true,
      eventId: true,
      event: { select: { sportId: true, sport: { select: { rosterRules: true } } } },
    },
  });
  if (!contest) {
    return { ok: false, status: 400, error: "Contest not found" };
  }

  const entered = await prisma.contestLineup.count({
    where: { contestId: input.contestId, userId: input.userId },
  });
  if (entered >= CONTEST_LINEUP_CAP) {
    return {
      ok: false,
      status: 400,
      error: `You can enter at most ${CONTEST_LINEUP_CAP} lineups in this contest`,
    };
  }

  const picks = await getParticipantIdsFromLineup(input.lineupId);
  const sportModule = requireSportModule(contest.event.sportId);
  const rules = contest.event.sport.rosterRules as {
    slotCount?: number;
    minPicks?: number;
    maxPicks?: number;
    allowDuplicates?: boolean;
  };
  const validation = await sportModule.validateRoster(contest.eventId, picks, {
    slotCount: rules.slotCount ?? 4,
    minPicks: rules.minPicks ?? 1,
    maxPicks: rules.maxPicks ?? 4,
    allowDuplicates: rules.allowDuplicates ?? false,
  });
  if (!validation.valid) {
    return { ok: false, status: 400, error: validation.errors.join(", ") };
  }

  return { ok: true };
}

export async function recordContestEntry(
  input: RecordContestEntryInput,
): Promise<RecordContestEntryResult> {
  const eligibility = await checkContestJoinEligibility(input);
  if (!eligibility.ok) return eligibility;

  const contest = await prisma.contest.findUnique({
    where: { id: input.contestId },
    select: { eventId: true, event: { select: { sportId: true } } },
  });
  if (!contest) {
    return { ok: false, status: 400, error: "Contest not found" };
  }

  const picks = await getParticipantIdsFromLineup(input.lineupId);
  const sportModule = requireSportModule(contest.event.sportId);
  const snapshot = sportModule.snapshotContestEntry
    ? await sportModule.snapshotContestEntry(contest.eventId, picks)
    : null;
  const scored =
    snapshot != null && sportModule.scoreContestEntry
      ? await sportModule.scoreContestEntry({
          eventId: contest.eventId,
          eventParticipantIds: picks,
          entrySnapshot: snapshot,
        })
      : null;

  await prisma.contestLineup.create({
    data: {
      contestId: input.contestId,
      lineupId: input.lineupId,
      userId: input.userId,
      entryId: input.entryId,
      status: "ACTIVE",
      ...(snapshot != null
        ? { entrySnapshot: snapshot as Prisma.InputJsonValue }
        : {}),
      ...(scored
        ? {
            score: scored.score,
            holes: scored.holes,
            points: scored.points,
            rankedPph: scored.rankedPph,
          }
        : {}),
    },
  });

  return { ok: true };
}
