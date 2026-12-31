import { describe, expect, it } from "vitest";
import { transformGolfParticipantScores } from "@cut/sport-pga-golf";

describe("transformGolfParticipantScores", () => {
  it("writes hole Stableford only and omits cut/position bonuses", () => {
    const result = transformGolfParticipantScores(
      { scoringData: { position: "T2", total: "-5" } },
      null,
      [{ scoringData: { position: "CUT" } }],
      2,
    );

    expect(result).toMatchObject({
      leaderboardPosition: "T2",
      stableford: null,
      total: 0,
    });
    expect(result).not.toHaveProperty("bonus");
    expect(result).not.toHaveProperty("cut");
  });

  it("sums stableford across four rounds from scorecard holes", () => {
    const makeRound = (roundNumber: number, birdiePar: number) => ({
      roundNumber,
      firstNine: {
        holes: [{ par: birdiePar, score: String(birdiePar - 1) }],
      },
      secondNine: {
        holes: [{ par: 4, score: "4" }],
      },
      total: 0,
    });

    const result = transformGolfParticipantScores(
      { scoringData: { position: "5", total: "-3" } },
      {
        roundScores: [makeRound(1, 4), makeRound(2, 5), makeRound(3, 3), makeRound(4, 4)],
      },
      [],
      2,
    );

    // Each round: birdie (+2) + par (0) = 2 stableford → 8 total
    expect(result?.stableford).toBe(8);
    expect(result?.total).toBe(8);
    expect(result?.r2?.total).toBe(2);
  });
});
