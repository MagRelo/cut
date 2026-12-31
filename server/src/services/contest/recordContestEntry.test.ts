import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  contestFindUnique,
  contestLineupCount,
  contestLineupCreate,
  getParticipantIdsFromLineup,
  validateRoster,
  snapshotContestEntry,
  scoreContestEntry,
} = vi.hoisted(() => ({
  contestFindUnique: vi.fn(),
  contestLineupCount: vi.fn(),
  contestLineupCreate: vi.fn(),
  getParticipantIdsFromLineup: vi.fn(),
  validateRoster: vi.fn(),
  snapshotContestEntry: vi.fn(),
  scoreContestEntry: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    contest: { findUnique: contestFindUnique },
    contestLineup: {
      count: contestLineupCount,
      create: contestLineupCreate,
    },
  },
}));

vi.mock("../../utils/lineupValidation.js", () => ({
  getParticipantIdsFromLineup,
}));

vi.mock("../../sports/registry.js", () => ({
  requireSportModule: () => ({
    validateRoster,
    snapshotContestEntry,
    scoreContestEntry,
  }),
}));

import {
  CONTEST_LINEUP_CAP,
  checkContestJoinEligibility,
  recordContestEntry,
} from "./recordContestEntry.js";

describe("recordContestEntry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    contestFindUnique.mockResolvedValue({
      id: "contest-1",
      eventId: "event-1",
      event: {
        sportId: "pga-golf",
        sport: {
          rosterRules: { slotCount: 4, minPicks: 1, maxPicks: 4, allowDuplicates: false },
        },
      },
    });
    contestLineupCount.mockResolvedValue(0);
    getParticipantIdsFromLineup.mockResolvedValue(["ep-1", "ep-2"]);
    validateRoster.mockResolvedValue({ valid: true, errors: [] });
    snapshotContestEntry.mockResolvedValue({
      picks: [
        { eventParticipantId: "ep-1", holesFinished: 18, stableford: 10 },
        { eventParticipantId: "ep-2", holesFinished: 18, stableford: 8 },
      ],
    });
    scoreContestEntry.mockResolvedValue({
      score: 50,
      holes: 0,
      points: 0,
      rankedPph: 0.25,
    });
    contestLineupCreate.mockResolvedValue({ id: "cl-1" });
  });

  it("rejects when user has reached the 5-lineup cap", async () => {
    contestLineupCount.mockResolvedValue(CONTEST_LINEUP_CAP);

    const result = await checkContestJoinEligibility({
      contestId: "contest-1",
      lineupId: "lineup-1",
      userId: "user-1",
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: `You can enter at most ${CONTEST_LINEUP_CAP} lineups in this contest`,
    });
    expect(validateRoster).not.toHaveBeenCalled();
  });

  it("rejects when roster validation fails (e.g. 10-hole floor)", async () => {
    validateRoster.mockResolvedValue({
      valid: false,
      errors: ["Every golfer must have at least 10 holes left"],
    });

    const result = await recordContestEntry({
      contestId: "contest-1",
      lineupId: "lineup-1",
      userId: "user-1",
      entryId: null,
    });

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "Every golfer must have at least 10 holes left",
    });
    expect(contestLineupCreate).not.toHaveBeenCalled();
  });

  it("snapshots picks and stores initial FORM 50 / rankedPph 0.25 on entry", async () => {
    const result = await recordContestEntry({
      contestId: "contest-1",
      lineupId: "lineup-1",
      userId: "user-1",
      entryId: "123",
    });

    expect(result).toEqual({ ok: true });
    expect(snapshotContestEntry).toHaveBeenCalledWith("event-1", ["ep-1", "ep-2"]);
    expect(contestLineupCreate).toHaveBeenCalledWith({
      data: {
        contestId: "contest-1",
        lineupId: "lineup-1",
        userId: "user-1",
        entryId: "123",
        status: "ACTIVE",
        entrySnapshot: {
          picks: [
            { eventParticipantId: "ep-1", holesFinished: 18, stableford: 10 },
            { eventParticipantId: "ep-2", holesFinished: 18, stableford: 8 },
          ],
        },
        score: 50,
        holes: 0,
        points: 0,
        rankedPph: 0.25,
      },
    });
  });
});
