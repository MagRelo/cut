import type { PeriodRules } from "@cut/sport-sdk";
import { type UserGroup } from "./userGroup";
import { type ContestLineup, type PickPopularityMap } from "./lineup";

export interface ContestEvent {
  id: string;
  sportId: string;
  externalId: string;
  isActive: boolean;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContestEventSummary {
  id: string;
  sportId: string;
  sportName: string;
  externalId: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
}

export interface ContestDirectoryEvent extends ContestEventSummary {
  isActive: boolean;
  metadata: Record<string, unknown> | null;
}

export type LeagueContest = Contest & {
  eventSummary?: ContestEventSummary;
};

export interface EventContestGroup {
  event: ContestDirectoryEvent;
  contests: Contest[];
}

export type ContestDirectoryScope = "live" | "past" | "all";

export interface ContestDirectoryResponse {
  upcoming: EventContestGroup[];
  live: EventContestGroup[];
  past: EventContestGroup[];
}

export type ContestStatus = "OPEN" | "ACTIVE" | "LOCKED" | "SETTLED" | "CANCELLED" | "CLOSED";
export type ContestType = "PUBLIC" | "PRIVATE" | "INVITE_ONLY";

// Contract-aligned primary gates (ContestController.state → ContestStatus).
// Prefer on-chain state when available; event status does not gate these.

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

/**
 * Contest settings persisted at create time. Payment token, operator, and referral stack are
 * factory immutables; settings store the expected operator as `operator` for display/verify.
 * The DB `endTime` column should match `new Date(expiryTimestamp * 1000)`.
 */
export interface ContestSettings {
  contestType: ContestType;
  chainId: number;
  maxEntry?: number;

  /** `_expiryTimestamp` (Unix seconds, uint256 on-chain) */
  expiryTimestamp: number;

  /** Factory `paymentToken` (display + verify encoding). */
  paymentTokenAddress: string;
  /** ERC-20 symbol at creation (display; token metadata is not in the contest contract). */
  paymentTokenSymbol: string;

  /** Factory `operator` address. */
  operator: string;

  /**
   * `_primaryDepositAmount` in human token units.
   * Same value used when calling `ContestFactory.createContest`.
   * Use `0` for a free Layer 1 (no primary stake; matches on-chain zero deposit).
   */
  primaryDeposit: number;

  /** `_referralNetworkBps` on-chain (invite network fee at settlement). */
  referralNetworkBps?: number;
  /** @deprecated Alias stored as `referralNetworkBps` on new contests. */
  oracleFeeBps?: number;
  /** `_referralGroupId` (bytes32 hex). */
  referralGroupId?: string;

  /**
   * `_primaryDepositSecondarySubsidyBps` — BPS of each primary deposit credited to
   * `secondaryPrimarySubsidyPerEntry` (unbacked); remainder to `primaryPrizePool`.
   * Host-capped at 1000 (10%).
   */
  primaryDepositSecondarySubsidyBps: number;

  /** @deprecated Stored JSON from older app builds; prefer `primaryDepositSecondarySubsidyBps`. */
  primaryEntryInvestmentShareBps?: number;

  /** Legacy catalytic contest params (older contracts / older stored JSON). */
  positionBonusShareBps?: number;
  targetPrimaryShareBps?: number;
  maxCrossSubsidyBps?: number;
}

export interface Contest {
  id: string;
  name: string;
  description: string | null;
  eventId: string;
  userGroupId: string;
  endTime: Date;
  status: ContestStatus;
  settings: ContestSettings;
  transactionId?: string;
  /** Factory ContestController address. Null for $0 (off-chain) contests. */
  address: string | null;
  chainId: number; // Chain ID (8453 for Base, 84532 for Base Sepolia)
  createdAt: Date;
  updatedAt: Date;
  userGroup?: UserGroup;
  event?: ContestEvent;
  contestLineups?: ContestLineup[];
  /** Per-player popularity after lock; keyed by eventParticipantId. */
  pickPopularity?: PickPopularityMap | null;
  pickPopularityLockedAt?: string | Date | null;
  /** Latest generated live-contest analysis (single snapshot). */
  commentary?: string | null;
  commentaryGeneratedAt?: string | Date | null;
  /** Rolling contest commentary feed document (story-typed items). */
  commentaryFeed?: unknown | null;
  commentaryFeedGeneratedAt?: string | Date | null;
  _count?: {
    contestLineups: number;
  };
  /** Settled pot in payment-token units (sum of on-chain payouts). */
  settledPot?: number | null;
  /** Ledger rows for settled contests (amounts from chain events). */
  onchainPayments?: OnchainPaymentView[];
  results?: {
    winningEntries: string[];
    payoutBps: number[];
    detailedResults: DetailedResult[];
    settleTx?: {
      hash: string;
    };
    snapshot?: ContestSnapshot; // Snapshot of contest state at settlement time
    pushPrimaryTxs?: { hash: string }[];
    pushSecondaryTxs?: { hash: string }[];
    pushPayoutsError?: string;
    secondaryPayouts?: SecondaryPayoutResult[];
    /** Invite / network rewards payout rows (optional; populated when settlement exposes them). */
    rewardsPayouts?: RewardsPayoutResult[];
  };
}

export type OnchainPaymentView = {
  kind: "PRIMARY" | "SECONDARY" | "REFERRAL";
  amountWei: string;
  walletAddress: string;
  username: string;
  userColor?: string;
  entryId?: string;
  shareBps?: number;
  position?: number;
  score?: number;
  playerLastNames?: string[];
  lineupName?: string;
  /** Lineup winning-score prediction (same-score tiebreaker). */
  prediction?: number | null;
  /** Distance from prediction to the contest winning score. */
  predictionDistance?: number | null;
  metadata?: Record<string, unknown>;
};

export interface CreateContestInput {
  name: string;
  eventId: string;
  /** Factory create tx. Required for paid contests; omit for $0. */
  transactionId?: string;
  /** ContestController address. Required for paid contests; omit for $0. */
  address?: string;
  chainId: number;
  settings: ContestSettings;
  description?: string;
  userGroupId?: string;
  /** League contests only. Server ignores this for public contests. */
  notifyLeagueMembers?: boolean;
}

/** Secondary (winner pool) payout row; ticket owner identity, not primary lineup owner. */
export interface SecondaryPayoutResult {
  walletAddress: string;
  amountWei: string;
  /** Share of winning-entry supply at settlement (basis points). Omitted on older settlements. */
  shareBps?: number;
  entryId: string;
  userId: string | null;
  username: string;
  userColor: string;
  ticketLineupName: string;
  ticketPlayerLastNames: string[];
}

/** Rewards / invite-network payout row (future: populated from settlement or indexer). */
export interface RewardsPayoutResult {
  walletAddress: string;
  amountWei: string;
  username: string;
  userColor?: string;
  /** Optional stable key when backend provides one. */
  entryId?: string;
}

export interface DetailedResult {
  username: string;
  lineupName: string;
  entryId: string;
  position: number;
  score: number;
  payoutBasisPoints: number;
  /** Players' last names sorted by `player.total` (descending). */
  playerLastNames?: string[];
  /** Resolved user color from `user.settings.color` (Tailwind gray-400 fallback). */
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

// Snapshot of contest state at settlement time (for display purposes)
export interface ContestSnapshot {
  contractBalance: string; // bigint as string
  primaryPrizePool: string; // bigint as string
  primarySideBalance: string; // bigint as string (total)
  secondarySideBalance: string; // bigint as string (total)
  totalSecondaryLiquidity: string; // bigint as string
  /** @deprecated Cross-subsidy metric from older contracts. */
  currentPrimaryShareBps?: number;
  primaryDepositSecondarySubsidyBps?: number;

  /** @deprecated Older settlement snapshots used this name for the same immutable. */
  primaryEntryInvestmentShareBps?: number;

  /** Legacy catalytic contest snapshot fields (older settled contests). */
  primaryPrizePoolSubsidy?: string; // bigint as string
  secondaryPrizePool?: string; // bigint as string
  secondaryPrizePoolSubsidy?: string; // bigint as string
  totalPrimaryPositionSubsidies?: string; // bigint as string
}

/** Which value from `TimelineDataPoint` to plot on the Y axis */
export type TimelineMetric = "score" | "sharePrice";

export interface TimelineDataPoint {
  timestamp: string;
  score: number;
  periodNumber?: number;
  /** Cost per $1 of potential winnings (server; matches BUY column when set) */
  sharePrice?: number | null;
}

export interface TimelineTeam {
  /** Join key to `ContestLineup.id` (from timeline API) */
  contestLineupId: string;
  userId: string;
  name: string;
  /** Username only (no lineup); used in chart legend */
  userName?: string;
  color: string;
  entryId?: string | null;
  /** From `GET /contests/:id/timeline` settlement overlay */
  isPrimaryPayoutWinner?: boolean;
  dataPoints: TimelineDataPoint[];
}

export interface TimelineData {
  /** From timeline API: contest SETTLED/CLOSED */
  contestFinished?: boolean;
  /** Sport-specific period labels and chart dividers. */
  periods?: PeriodRules | null;
  teams: TimelineTeam[];
}
