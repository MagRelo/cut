import type { EventStatus } from "@cut/sport-sdk";
import { prisma } from "../lib/prisma.js";
import { requireSportModule } from "../sports/registry.js";
import {
  canAddPrimaryPosition,
  type ContestStatus,
} from "../services/shared/types.js";
import { resolveContestStatus } from "./resolveContestStatus.js";

export type LineupEditBlock =
  | { code: "not_found" }
  | { code: "event_not_editable"; eventStatus: EventStatus }
  | { code: "contest_not_editable"; contestId: string; contestStatus: string };

/**
 * Entered contest lineups stay editable only while the contest is OPEN.
 */
export function contestAllowsLineupEdits(status: string): boolean {
  return status === "OPEN";
}

/**
 * Unentered contest drafts follow the join window (OPEN or ACTIVE).
 */
export function contestAllowsLineupCreate(status: string): boolean {
  return canAddPrimaryPosition(status as ContestStatus);
}

export async function getEventEditBlock(
  eventId: string,
  sportId: string,
): Promise<LineupEditBlock | null> {
  const sportModule = requireSportModule(sportId);
  const eventStatus = await sportModule.getEventStatus(eventId);

  if (eventStatus === "LIVE" || eventStatus === "COMPLETE") {
    return { code: "event_not_editable", eventStatus };
  }

  return null;
}

async function contestStatusBlock(
  contestId: string,
  allowed: (status: string) => boolean,
): Promise<LineupEditBlock | null> {
  const contest = await prisma.contest.findUnique({
    where: { id: contestId },
    select: {
      id: true,
      status: true,
      address: true,
      chainId: true,
    },
  });

  if (!contest) {
    return { code: "not_found" };
  }

  const status = await resolveContestStatus(contest);
  if (!allowed(status)) {
    return {
      code: "contest_not_editable",
      contestId: contest.id,
      contestStatus: status,
    };
  }

  return null;
}

/** Contest-scoped entered-lineup edits: contest OPEN only (prefer on-chain state). */
export async function getContestEditBlock(
  contestId: string,
): Promise<LineupEditBlock | null> {
  return contestStatusBlock(contestId, contestAllowsLineupEdits);
}

/** Contest-scoped create / unentered draft: join window OPEN or ACTIVE. */
export async function getContestCreateBlock(
  contestId: string,
): Promise<LineupEditBlock | null> {
  return contestStatusBlock(contestId, contestAllowsLineupCreate);
}

export async function getLineupEditBlock(
  lineupId: string,
  userId: string,
): Promise<LineupEditBlock | null> {
  const lineup = await prisma.lineup.findFirst({
    where: { id: lineupId, userId },
    select: {
      eventId: true,
      contestId: true,
      event: { select: { sportId: true } },
      contestLineups: {
        select: {
          contestId: true,
          contest: {
            select: { id: true, status: true, address: true, chainId: true },
          },
        },
      },
    },
  });

  if (!lineup) {
    return { code: "not_found" };
  }

  const contestScoped =
    Boolean(lineup.contestId) || lineup.contestLineups.length > 0;

  // Entered lineups freeze once the contest leaves OPEN or the event starts
  // (covers the brief window after an empty paid contest receives its first live entry).
  // Unentered drafts stay editable through the join window.
  if (contestScoped) {
    if (lineup.contestLineups.length > 0) {
      for (const entry of lineup.contestLineups) {
        const status = await resolveContestStatus(entry.contest);
        if (!contestAllowsLineupEdits(status)) {
          return {
            code: "contest_not_editable",
            contestId: entry.contestId,
            contestStatus: status,
          };
        }
      }
      return getEventEditBlock(lineup.eventId, lineup.event.sportId);
    }

    if (lineup.contestId) {
      return getContestCreateBlock(lineup.contestId);
    }

    return null;
  }

  return getEventEditBlock(lineup.eventId, lineup.event.sportId);
}

export function lineupEditBlockToHttp(block: LineupEditBlock): {
  status: 403 | 404;
  body: Record<string, unknown>;
} {
  switch (block.code) {
    case "not_found":
      return { status: 404, body: { error: "Lineup not found" } };
    case "event_not_editable":
      return {
        status: 403,
        body: {
          error: "Event editing is not allowed",
          message: "Cannot edit lineups while the event is live or complete",
          eventStatus: block.eventStatus,
        },
      };
    case "contest_not_editable":
      return {
        status: 403,
        body: {
          error: "Contest lineup editing is not allowed",
          message: "Cannot edit lineups after contest entry has closed",
          contestId: block.contestId,
          contestStatus: block.contestStatus,
        },
      };
  }
}
