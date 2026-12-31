/**
 * Batch lock contests for cron, admin, or CLI.
 *
 * Inspects OPEN and ACTIVE contests. When the sport says the entry window is closed:
 * cancel empty contests, otherwise lock (join and Winner Pool close together).
 */

import { prisma } from "../../lib/prisma.js";
import { requireSportModule } from "../../sports/registry.js";
import { activateContest } from "../contest/activateContest.js";
import { cancelContest } from "../contest/cancelContest.js";
import { lockContest } from "../contest/lockContest.js";
import { type BatchOperationResult, type OperationResult } from "../shared/types.js";

export const NO_ENTRIES_AT_LOCK_REASON = "No entries when contest entry closed";

async function contestShouldLock(contest: {
  eventId: string;
  event: { sportId: string };
}): Promise<boolean> {
  const sportModule = requireSportModule(contest.event.sportId);
  if (sportModule.shouldLockContest) {
    return sportModule.shouldLockContest(contest.eventId);
  }
  const eventStatus = await sportModule.getEventStatus(contest.eventId);
  return sportModule.shouldSettleContest(eventStatus);
}

export async function batchLockContests(): Promise<BatchOperationResult> {
  try {
    const openOrActive = await prisma.contest.findMany({
      where: {
        status: { in: ["OPEN", "ACTIVE"] },
        chainId: {
          in: [8453, 84532],
        },
      },
      select: {
        id: true,
        name: true,
        status: true,
        chainId: true,
        eventId: true,
        event: { select: { sportId: true } },
        _count: { select: { contestLineups: true } },
      },
    });

    const contests = [];
    for (const contest of openOrActive) {
      if (await contestShouldLock(contest)) {
        contests.push(contest);
      }
    }

    if (contests.length === 0) {
      return {
        total: 0,
        succeeded: 0,
        failed: 0,
        results: [],
      };
    }

    const results: OperationResult[] = [];
    for (const contest of contests) {
      let result: OperationResult;
      if (contest._count.contestLineups === 0) {
        result = await cancelContest(contest.id, NO_ENTRIES_AT_LOCK_REASON);
      } else {
        if (contest.status === "OPEN") {
          const activated = await activateContest(contest.id);
          if (!activated.success) {
            results.push(activated);
            continue;
          }
        }
        result = await lockContest(contest.id);
      }
      results.push(result);

      if (result.success) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return {
      total: contests.length,
      succeeded,
      failed,
      results,
    };
  } catch (error) {
    console.error("[batchLockContests] Error in batch operation:", error);
    throw error;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  batchLockContests()
    .then((result) => {
      console.log("Batch lock contests completed:", result);
      process.exit(result.failed > 0 ? 1 : 0);
    })
    .catch((error) => {
      console.error("Batch lock contests failed:", error);
      process.exit(1);
    });
}
