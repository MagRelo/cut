import type { PgaGolfHandlers } from "@cut/sport-pga-golf";
import {
  GOLF_MIN_ELIGIBLE_GOLFERS,
  GOLF_PICK_FLOOR_HOLES,
  golfEventStatusFromMetadata,
  golfHolesRemaining,
  scoreGolfEntry,
  snapshotGolfEntry,
  validateGolfRoster,
  PGA_GOLF_SPORT_ID,
  type GolfEntrySnapshot,
} from "@cut/sport-pga-golf";
import { readCurrentPeriod } from "@cut/sport-sdk";
import { prisma } from "../../lib/prisma.js";
import { detectAndEnqueueContestFeed } from "./commentary/detectAndEnqueueContestFeed.js";
import { initGolfEvent } from "./initEvent.js";
import { syncGolfEventMetadata } from "./syncMetadata.js";
import { syncGolfParticipantField } from "./syncField.js";
import { syncGolfLiveScores } from "./syncLiveScores.js";

function inField(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return true;
  }
  return (metadata as Record<string, unknown>).inField !== false;
}

async function golfEventContext(eventId: string) {
  const event = await prisma.competitionEvent.findFirst({
    where: { id: eventId, sportId: PGA_GOLF_SPORT_ID },
    select: { metadata: true },
  });
  return {
    metadata: event?.metadata ?? null,
    status: golfEventStatusFromMetadata(event?.metadata ?? null),
    currentPeriod: readCurrentPeriod(event?.metadata) ?? 1,
  };
}

export function createPgaGolfHandlers(): PgaGolfHandlers {
  return {
    initEvent: async (externalId) => {
      await initGolfEvent(externalId);
    },
    syncEventMetadata: syncGolfEventMetadata,
    syncParticipantField: syncGolfParticipantField,
    syncLiveScores: syncGolfLiveScores,
    afterLiveScoreSync: detectAndEnqueueContestFeed,

    async getEventMetadata(eventId) {
      const event = await prisma.competitionEvent.findFirst({
        where: { id: eventId, sportId: PGA_GOLF_SPORT_ID },
        select: { metadata: true },
      });
      return event?.metadata ?? null;
    },

    async getCandidateRows(eventId) {
      const rows = await prisma.eventParticipant.findMany({
        where: {
          eventId,
          participant: {
            sportId: PGA_GOLF_SPORT_ID,
          },
        },
        include: {
          participant: {
            select: {
              displayName: true,
              externalId: true,
              metadata: true,
            },
          },
        },
        orderBy: { participant: { displayName: "asc" } },
      });

      return rows
        .filter((row) => {
          const metadata = row.participant.metadata;
          if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
            return true;
          }
          return (metadata as Record<string, unknown>).inField !== false;
        })
        .map((row) => ({
          id: row.id,
          participantId: row.participantId,
          total: row.total,
          scoreData: row.scoreData,
          participant: row.participant,
        }));
    },

    async getEventParticipantTotals(_eventId, eventParticipantIds) {
      if (eventParticipantIds.length === 0) {
        return 0;
      }

      const rows = await prisma.eventParticipant.findMany({
        where: { id: { in: eventParticipantIds } },
        select: { total: true },
      });

      return rows.reduce((sum, row) => sum + (row.total ?? 0), 0);
    },

    async validateRoster(eventId, picks, rules) {
      const rows = await prisma.eventParticipant.findMany({
        where: { eventId },
        select: { id: true, scoreData: true },
      });
      const validIds = new Set(rows.map((row) => row.id));
      const base = validateGolfRoster(picks, rules, validIds);
      if (!base.valid) return base;

      const { status, currentPeriod } = await golfEventContext(eventId);
      if (status !== "LIVE") return base;

      const byId = new Map(rows.map((row) => [row.id, row]));
      const errors: string[] = [];
      for (const pickId of picks) {
        const row = byId.get(pickId);
        if (!row) continue;
        if (golfHolesRemaining(row.scoreData, currentPeriod) < GOLF_PICK_FLOOR_HOLES) {
          errors.push(`Pick ${pickId} has fewer than ${GOLF_PICK_FLOOR_HOLES} holes left`);
        }
      }
      return { valid: errors.length === 0, errors };
    },

    async shouldLockContest(eventId) {
      const { status, currentPeriod } = await golfEventContext(eventId);
      if (status === "SCHEDULED") return false;
      const rows = await prisma.eventParticipant.findMany({
        where: { eventId },
        select: { scoreData: true, participant: { select: { metadata: true } } },
      });
      const eligible = rows.filter(
        (row) =>
          inField(row.participant.metadata) &&
          golfHolesRemaining(row.scoreData, currentPeriod) >= GOLF_PICK_FLOOR_HOLES,
      ).length;
      return eligible < GOLF_MIN_ELIGIBLE_GOLFERS;
    },

    async snapshotContestEntry(_eventId, eventParticipantIds) {
      const rows = await prisma.eventParticipant.findMany({
        where: { id: { in: eventParticipantIds } },
        select: { id: true, scoreData: true },
      });
      const byId = new Map(rows.map((row) => [row.id, row.scoreData]));
      return snapshotGolfEntry(
        eventParticipantIds.map((eventParticipantId) => ({
          eventParticipantId,
          scoreData: byId.get(eventParticipantId) ?? null,
        })),
      );
    },

    async scoreContestEntry({ eventParticipantIds, entrySnapshot }) {
      const rows = await prisma.eventParticipant.findMany({
        where: { id: { in: eventParticipantIds } },
        select: { id: true, scoreData: true },
      });
      const byId = new Map(rows.map((row) => [row.id, row.scoreData]));
      return scoreGolfEntry(
        eventParticipantIds.map((eventParticipantId) => ({
          eventParticipantId,
          scoreData: byId.get(eventParticipantId) ?? null,
        })),
        (entrySnapshot as GolfEntrySnapshot | null) ?? { picks: [] },
      );
    },
  };
}
