import { describe, expect, it } from "vitest";
import {
  golfHolesFinished,
  golfHolesRemaining,
  scoreGolfEntry,
  snapshotGolfEntry,
  startingGolfEntryScore,
} from "./form.js";

function holes(stableford: Array<number | null>) {
  return {
    holes: {
      stableford,
      par: Array(stableford.length).fill(4),
    },
  };
}

describe("golf FORM", () => {
  it("starts a new entry at FORM 50", () => {
    expect(startingGolfEntryScore()).toEqual({
      score: 50,
      holes: 0,
      points: 0,
      rankedPph: 0.25,
    });
  });

  it("scores only holes finished after the snapshot", () => {
    const before = { r1: holes([2, 0, null]) };
    const after = { r1: holes([2, 0, 2]) };
    const snapshot = snapshotGolfEntry([{ eventParticipantId: "p1", scoreData: before }]);
    expect(golfHolesFinished(before)).toBe(2);
    expect(scoreGolfEntry([{ eventParticipantId: "p1", scoreData: after }], snapshot)).toMatchObject({
      holes: 1,
      points: 2,
    });
  });

  it("counts tournament holes remaining and treats CUT, WD, DQ, MDF as zero", () => {
    expect(golfHolesRemaining({ r1: holes(Array(9).fill(0)) }, 1)).toBe(63);
    expect(golfHolesRemaining({ leaderboardPosition: "CUT" }, 3)).toBe(0);
    expect(golfHolesRemaining({ leaderboardPosition: "WD" }, 2)).toBe(0);
    expect(golfHolesRemaining({ leaderboardPosition: "DQ" }, 2)).toBe(0);
    expect(golfHolesRemaining({ leaderboardPosition: "MDF" }, 4)).toBe(0);
  });
});
