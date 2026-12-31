import {
  canAddPrimaryPosition,
  type ContestStatus,
} from "../types/contest";
import type { EventStatus } from "../types/event";

export const CONTEST_LINEUP_CAP = 5;

/** ContestController `state()` enum → DB status (mirrors server `contractStateToStatus`). */
const ON_CHAIN_TO_STATUS: Record<number, ContestStatus> = {
  0: "OPEN",
  1: "ACTIVE",
  2: "LOCKED",
  3: "SETTLED",
  4: "CANCELLED",
  5: "CLOSED",
};

/** Map ContestController `state()` to DB contest status strings. */
export function contestStatusFromOnChainState(
  state: number | undefined,
): ContestStatus | undefined {
  if (state === undefined || !(state in ON_CHAIN_TO_STATUS)) return undefined;
  return ON_CHAIN_TO_STATUS[state];
}

/** Effective contest status: on-chain when available, else DB. */
export function effectiveContestStatus(
  contestStatus: ContestStatus,
  contestStateOnChain?: number,
): ContestStatus {
  return contestStatusFromOnChainState(contestStateOnChain) ?? contestStatus;
}

/**
 * Unentered contest drafts follow the join window (`OPEN` or `ACTIVE`).
 */
export function canEditLineupForContest(
  contestStatus: ContestStatus,
  contestStateOnChain?: number,
): boolean {
  return canAddPrimaryPosition(effectiveContestStatus(contestStatus, contestStateOnChain));
}

/** Entered contest lineups stay editable only while the contest is OPEN and the event has not started. */
export function canEditEnteredLineupForContest(
  contestStatus: ContestStatus,
  contestStateOnChain?: number,
  eventStatus?: EventStatus,
): boolean {
  if (eventStatus === "LIVE" || eventStatus === "COMPLETE") return false;
  return effectiveContestStatus(contestStatus, contestStateOnChain) === "OPEN";
}
