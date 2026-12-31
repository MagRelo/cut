import { beforeEach, describe, expect, it, vi } from "vitest";
import { rankGolfEntries } from "@cut/sport-pga-golf";

const {
  sportFindUnique,
  contestLineupFindMany,
  contestLineupUpdate,
  contestUpdate,
  eventFindUnique,
  timelineCreateMany,
  scoreContestEntry,
} = vi.hoisted(() => ({
  sportFindUnique: vi.fn(),
  contestLineupFindMany: vi.fn(),
  contestLineupUpdate: vi.fn(),
  contestUpdate: vi.fn(),
  eventFindUnique: vi.fn(),
  timelineCreateMany: vi.fn(),
  scoreContestEntry: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sport: { findUnique: sportFindUnique },
    contestLineup: {
      findMany: contestLineupFindMany,
      update: contestLineupUpdate,
    },
    eventParticipant: {
      findMany: vi.fn(async () => [
        { id: "ep-1", total: 10 },
        { id: "ep-2", total: 10 },
      ]),
    },
    contest: { update: contestUpdate },
    competitionEvent: { findUnique: eventFindUnique },
    contestLineupTimeline: { createMany: timelineCreateMany },
  },
}));

vi.mock("../sports/registry.js", () => ({
  requireSportModule: () => ({
    scoreContestEntry,
    rankEntries: rankGolfEntries,
  }),
}));

import { updateContestLineupsForEvent } from "./updateContestLineups.js";

describe("updateContestLineupsForEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sportFindUnique.mockResolvedValue({
      scoringRules: { aggregation: "sum", direction: "higher_wins" },
    });
    eventFindUnique.mockResolvedValue({ metadata: { currentRound: 2 } });
    contestLineupUpdate.mockResolvedValue({});
    contestUpdate.mockResolvedValue({});
    timelineCreateMany.mockResolvedValue({ count: 2 });
  });

  it("scores via scoreContestEntry and ranks by unrounded rankedPph", async () => {
    const entryA = {
      id: "cl-a",
      contestId: "contest-1",
      entryId: "1",
      score: 50,
      baseScore: 0,
      popularityBonus: 0,
      holes: 0,
      points: 0,
      rankedPph: 0.25,
      position: 0,
      entrySnapshot: { picks: [] },
      createdAt: new Date("2026-06-01T12:00:00Z"),
      contest: {
        id: "contest-1",
        status: "ACTIVE",
        pickPopularity: null,
        pickPopularityLockedAt: new Date("2026-06-01T10:00:00Z"),
      },
      lineup: {
        prediction: 70,
        picks: [{ eventParticipantId: "ep-1", eventParticipant: { id: "ep-1", total: 10 } }],
      },
    };
    const entryB = {
      ...entryA,
      id: "cl-b",
      entryId: "2",
      createdAt: new Date("2026-06-01T11:00:00Z"),
      lineup: {
        prediction: 70,
        picks: [{ eventParticipantId: "ep-2", eventParticipant: { id: "ep-2", total: 10 } }],
      },
    };

    contestLineupFindMany.mockResolvedValue([entryA, entryB]);
    // Both round to FORM 55, but entryA has higher unrounded rankedPph so entryA must rank 1st.
    scoreContestEntry.mockImplementation(async ({ eventParticipantIds }: { eventParticipantIds: string[] }) => {
      if (eventParticipantIds[0] === "ep-1") {
        return { score: 55, holes: 18, points: 7, rankedPph: 0.277 };
      }
      return { score: 55, holes: 18, points: 7, rankedPph: 0.274 };
    });

    await updateContestLineupsForEvent("event-1", "pga-golf");

    expect(contestLineupUpdate).toHaveBeenCalledWith({
      where: { id: "cl-a" },
      data: {
        score: 55,
        baseScore: 7,
        popularityBonus: 0,
        holes: 18,
        points: 7,
        rankedPph: 0.277,
      },
    });
    expect(contestLineupUpdate).toHaveBeenCalledWith({
      where: { id: "cl-a" },
      data: { position: 1 },
    });
    expect(contestLineupUpdate).toHaveBeenCalledWith({
      where: { id: "cl-b" },
      data: { position: 2 },
    });
  });
});
