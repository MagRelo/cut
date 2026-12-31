import type {
  Candidate,
  EventStatus,
  LineupEntryInput,
  PayoutVector,
  RankedEntry,
  RosterRules,
  ValidationResult,
} from "./types.js";

export interface SportModule {
  readonly id: string;

  initEvent(externalId: string): Promise<void>;
  syncEventMetadata(eventId: string): Promise<void>;
  syncParticipantField(eventId: string): Promise<void>;
  syncLiveScores(eventId: string): Promise<void>;
  shouldSyncLiveScores(eventId: string): Promise<boolean>;
  getEventStatus(eventId: string): Promise<EventStatus>;

  getCandidatePool(eventId: string): Promise<Candidate[]>;
  validateRoster(
    eventId: string,
    picks: string[],
    rules: RosterRules,
  ): Promise<ValidationResult>;
  handleWithdrawals?(eventId: string): Promise<void>;

  aggregateLineupScore(
    eventId: string,
    eventParticipantIds: string[],
  ): Promise<number>;
  rankEntries(entries: LineupEntryInput[]): RankedEntry[];

  shouldActivateContest(eventStatus: EventStatus | string): boolean;
  shouldSettleContest(eventStatus: EventStatus | string): boolean;
  /** True when a legal roster can no longer be built. Default sports lock at settle. */
  shouldLockContest?(eventId: string): Promise<boolean>;
  snapshotContestEntry?(
    eventId: string,
    eventParticipantIds: string[],
  ): Promise<unknown>;
  scoreContestEntry?(input: {
    eventId: string;
    eventParticipantIds: string[];
    entrySnapshot: unknown;
  }): Promise<{
    score: number;
    holes: number;
    points: number;
    rankedPph: number;
  }>;
  derivePayoutVector?(
    ranked: RankedEntry[],
    entryCount: number,
  ): PayoutVector;

  /**
   * After live scores + lineup totals for this event.
   * Optional; must stay fast (no LLM / long external waits).
   */
  afterLiveScoreSync?(eventId: string): Promise<void>;
}
