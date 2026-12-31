import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  contestFindMany,
  shouldLockContest,
  activateContest,
  cancelContest,
  lockContest,
} = vi.hoisted(() => ({
  contestFindMany: vi.fn(),
  shouldLockContest: vi.fn(),
  activateContest: vi.fn(),
  cancelContest: vi.fn(),
  lockContest: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    contest: { findMany: contestFindMany },
  },
}));

vi.mock("../../sports/registry.js", () => ({
  requireSportModule: () => ({
    shouldLockContest,
  }),
}));

vi.mock("../contest/activateContest.js", () => ({
  activateContest,
}));

vi.mock("../contest/cancelContest.js", () => ({
  cancelContest,
}));

vi.mock("../contest/lockContest.js", () => ({
  lockContest,
}));

import { NO_ENTRIES_AT_LOCK_REASON, batchLockContests } from "./batchLockContests.js";

describe("batchLockContests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    shouldLockContest.mockResolvedValue(true);
    activateContest.mockResolvedValue({ success: true, contestId: "c-open-full" });
    cancelContest.mockResolvedValue({ success: true, contestId: "c-empty" });
    lockContest.mockResolvedValue({ success: true, contestId: "c-active" });
  });

  it("cancels empty OPEN/ACTIVE contests, activates then locks OPEN with entries, and locks ACTIVE with entries", async () => {
    contestFindMany.mockResolvedValue([
      {
        id: "c-open-empty",
        name: "Empty Open",
        status: "OPEN",
        chainId: 8453,
        eventId: "event-1",
        event: { sportId: "pga-golf" },
        _count: { contestLineups: 0 },
      },
      {
        id: "c-active-empty",
        name: "Empty Free",
        status: "ACTIVE",
        chainId: 8453,
        eventId: "event-1",
        event: { sportId: "pga-golf" },
        _count: { contestLineups: 0 },
      },
      {
        id: "c-open-full",
        name: "Late Join Paid",
        status: "OPEN",
        chainId: 8453,
        eventId: "event-1",
        event: { sportId: "pga-golf" },
        _count: { contestLineups: 2 },
      },
      {
        id: "c-active-full",
        name: "Live Paid",
        status: "ACTIVE",
        chainId: 8453,
        eventId: "event-1",
        event: { sportId: "pga-golf" },
        _count: { contestLineups: 5 },
      },
    ]);

    const promise = batchLockContests();
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.total).toBe(4);
    expect(result.succeeded).toBe(4);
    expect(result.failed).toBe(0);
    expect(cancelContest).toHaveBeenCalledWith("c-open-empty", NO_ENTRIES_AT_LOCK_REASON);
    expect(cancelContest).toHaveBeenCalledWith("c-active-empty", NO_ENTRIES_AT_LOCK_REASON);
    expect(activateContest).toHaveBeenCalledWith("c-open-full");
    expect(lockContest).toHaveBeenCalledWith("c-open-full");
    expect(lockContest).toHaveBeenCalledWith("c-active-full");
    vi.useRealTimers();
  });

  it("skips contests whose sport says entry is still open", async () => {
    shouldLockContest.mockResolvedValue(false);
    contestFindMany.mockResolvedValue([
      {
        id: "c-open",
        name: "Still Open",
        status: "ACTIVE",
        chainId: 8453,
        eventId: "event-1",
        event: { sportId: "pga-golf" },
        _count: { contestLineups: 3 },
      },
    ]);

    const result = await batchLockContests();

    expect(result).toEqual({ total: 0, succeeded: 0, failed: 0, results: [] });
    expect(cancelContest).not.toHaveBeenCalled();
    expect(lockContest).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
