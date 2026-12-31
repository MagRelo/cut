/**
 * Shared types for contest management services
 */

// On-chain ContestController.state enum (no CLOSED — terminal states are SETTLED / CANCELLED)
export enum ContestState {
  OPEN = 0,
  ACTIVE = 1,
  LOCKED = 2,
  SETTLED = 3,
  CANCELLED = 4,
}

// Database status. CLOSED is a legacy value with no writer.
// Terminal states are SETTLED and CANCELLED.
//
// Paid activate, lock, and cancel confirm the receipt and state() before the
// row moves, so a reverted transaction no longer leaves the row ahead of the
// chain. The next call adopts a chain that is already at that function's
// target (OPEN row + ACTIVE chain, ACTIVE row + LOCKED chain, pre-settle row
// + CANCELLED chain) and does not send another transaction. A row already
// ahead of the chain is not rolled back. Chain SETTLED is written only by
// settleContest, after payouts are recorded.
export type ContestStatus = "OPEN" | "ACTIVE" | "LOCKED" | "SETTLED" | "CANCELLED" | "CLOSED";

// Convert contract state to database status string
export function contractStateToStatus(state: ContestState): ContestStatus {
  const mapping: Record<ContestState, ContestStatus> = {
    [ContestState.OPEN]: "OPEN",
    [ContestState.ACTIVE]: "ACTIVE",
    [ContestState.LOCKED]: "LOCKED",
    [ContestState.SETTLED]: "SETTLED",
    [ContestState.CANCELLED]: "CANCELLED",
  };
  return mapping[state];
}

/** Stored JSON; matches `ContestController` constructor. */
export interface ContestSettings {
  contestType?: string;
  chainId: number;
  maxPlayers?: number;
  scoringType?: "STABLEFORD" | "STROKE_PLAY";

  /** `_expiryTimestamp` (Unix seconds) */
  expiryTimestamp: number;

  paymentTokenAddress: string;
  paymentTokenSymbol: string;
  operator: string;
  /** Human token units. `0` = off-chain contest (no escrow). Paid maps to `_primaryDepositAmount` on-chain. */
  primaryDeposit: number;
  /** `_referralNetworkBps` on ContestController. */
  referralNetworkBps?: number;
  /** @deprecated Stored on older contests; maps to referral network bps in UI. */
  oracleFeeBps?: number;
  referralGroupId?: string;
  /** BPS of each primary deposit to per-entry secondary subsidy (`primaryDepositSecondarySubsidyBps` on-chain). */
  primaryDepositSecondarySubsidyBps?: number;

  /** @deprecated Older stored JSON only; treat as legacy alias when `primaryDepositSecondarySubsidyBps` is absent. */
  primaryEntryInvestmentShareBps?: number;

  /** Legacy catalytic contest params (older contracts / older stored JSON). */
  positionBonusShareBps?: number;
  targetPrimaryShareBps?: number;
  maxCrossSubsidyBps?: number;
}

// Snapshot of contest state at settlement time (for display purposes)
export interface ContestSnapshot {
  contractBalance: string; // bigint as string
  primaryPrizePool: string; // bigint as string
  primarySideBalance: string; // bigint as string (total)
  secondarySideBalance: string; // bigint as string (total)
  totalSecondaryLiquidity: string; // bigint as string
  /** @deprecated Cross-subsidy metric from older contracts; not stored on new settlements. */
  currentPrimaryShareBps?: number;
  primaryDepositSecondarySubsidyBps?: number;

  /** @deprecated Older settlement snapshots. */
  primaryEntryInvestmentShareBps?: number;

  /** Legacy catalytic contest snapshot fields (older settled contests). */
  primaryPrizePoolSubsidy?: string; // bigint as string
  secondaryPrizePool?: string; // bigint as string
  secondaryPrizePoolSubsidy?: string; // bigint as string
  totalPrimaryPositionSubsidies?: string; // bigint as string
}

// Contest results (stored in DB as JSON after settlement)
export interface ContestResults {
  winningEntries: string[]; // Entry IDs that won
  payoutBps: number[]; // Basis points for each winner (must sum to 10000)
  detailedResults: DetailedResult[];
  settleTx?: {
    hash: string;
  };
  snapshot?: ContestSnapshot; // Snapshot of contest state at settlement time
  /** Oracle pushPrimaryPayouts tx hashes (after settlement). */
  pushPrimaryTxs?: { hash: string }[];
  /** Oracle pushSecondaryPayouts tx hashes. */
  pushSecondaryTxs?: { hash: string }[];
  /** Set when post-settlement push steps fail partially or fully (on-chain may still be settled). */
  pushPayoutsError?: string;
  /**
   * Winner-pool (secondary) payouts: one row per `SecondaryPayoutClaimed` participant.
   * Identity fields denormalize the **ticket owner** (shareholder), not the primary lineup owner.
   */
  secondaryPayouts?: SecondaryPayoutResult[];
}

/** One secondary payout recipient at settlement push time (denormalized for Results UI). */
export interface SecondaryPayoutResult {
  walletAddress: string;
  amountWei: string;
  /** Share of winning-entry supply at push time (basis points; sums to ≤ 10000 across recipients). */
  shareBps: number;
  /** Entry the shares were on (winning prediction entry when paid). */
  entryId: string;
  userId: string | null;
  username: string;
  userColor: string;
  /** Backing contest lineup name for `entryId` (what the ticket was on). */
  ticketLineupName: string;
  /** Player last names for that backing lineup, sorted by tournament total descending. */
  ticketPlayerLastNames: string[];
}

export interface DetailedResult {
  username: string;
  lineupName: string;
  entryId: string;
  position: number;
  score: number;
  payoutBasisPoints: number;
  /**
   * Last names of the players in the lineup, sorted by `player.total` descending.
   * Filled in during settlement for display on the results panel.
   */
  playerLastNames?: string[];
  /**
   * Color resolved from the owning user's settings (Tailwind gray-400 fallback).
   * Used for results panel row accent.
   */
  userColor?: string;
  /**
   * Total primary payout amount (winner pool part) at settlement time, in wei as string.
   * Preserved so the UI can show the amount even after claimable state is zeroed on-chain.
   */
  payoutAmountWei?: string;
  /**
   * Position bonus amount at settlement time, in wei as string.
   * Preserved so the UI can show the amount even after claimable state is zeroed on-chain.
   */
  positionBonusAmountWei?: string;
  /** Lineup winning-score prediction used as the same-score tiebreaker. */
  prediction?: number | null;
  /** Absolute distance from this lineup's prediction to the contest winning score. */
  predictionDistance?: number | null;
}

// Operation result types
export interface OperationResult {
  success: boolean;
  contestId: string;
  transactionHash?: string;
  error?: string;
}

export interface BatchOperationResult {
  total: number;
  succeeded: number;
  failed: number;
  /** Invite sync: users skipped because referrer is not on-chain yet. */
  deferred?: number;
  results: OperationResult[];
}

// Contract-aligned primary gates (ContestController.state → ContestStatus).
// Event status only drives cron activate/settle — not these helpers.

/** `addPrimaryPosition` — OPEN or ACTIVE. */
export function canAddPrimaryPosition(contestStatus: ContestStatus): boolean {
  return contestStatus === "OPEN" || contestStatus === "ACTIVE";
}

/** `removePrimaryPosition` — OPEN or CANCELLED (full refund). */
export function canRemovePrimaryPosition(contestStatus: ContestStatus): boolean {
  return contestStatus === "OPEN" || contestStatus === "CANCELLED";
}

/** Secondary buys — OPEN or ACTIVE. */
export function areSecondaryActionsLocked(contestStatus: ContestStatus): boolean {
  return contestStatus !== "OPEN" && contestStatus !== "ACTIVE";
}
