import type { ComponentType } from "react";
import type { CandidateSortConfig } from "./candidateSort.js";
import type { PeriodRules } from "./periods.js";
import type { Candidate, CompetitionEventShell, EventStatus } from "./types.js";

export interface CandidateRowProps {
  candidate: Candidate;
  onSelect?: () => void;
  isSelected?: boolean;
  disabled?: boolean;
  status?: EventStatus;
  eventMetadata?: unknown;
}

export interface ParticipantRowProps {
  candidate: Candidate;
  status: EventStatus;
  onClick?: () => void;
  ownershipPercentage?: number;
  eventMetadata?: unknown;
}

export interface ParticipantDetailProps {
  candidate: Candidate;
  status: EventStatus;
  /** Icon beside PTS in the header row: scorecard (default in lists) or share (detail modal default). */
  rowTrailing?: "scorecard" | "share";
  onShare?: () => void;
  eventMetadata?: unknown;
  /** Contest lineup join time; shown on the golf scorecard only. */
  scoringStartedAt?: string | Date | null;
}

/** Default hero tint over event header / contest group backgrounds. */
export const DEFAULT_EVENT_HERO_OVERLAY_CLASSNAME = "bg-black/30";

export type EventSummarySurface = "hero" | "content";

export interface EventSummaryProps {
  event: CompetitionEventShell;
  /** `hero` = image + tint (default); `content` = text only for embedding in a parent surface. */
  surface?: EventSummarySurface;
}

export interface SportUIPlugin {
  CandidateRow: ComponentType<CandidateRowProps>;
  ParticipantRow: ComponentType<ParticipantRowProps>;
  ParticipantDetail: ComponentType<ParticipantDetailProps>;
  EventSummary?: ComponentType<EventSummaryProps>;
  resolveEventHeroImage?: (event: CompetitionEventShell) => string | null;
  /** Optional Tailwind classes for hero background positioning (e.g. object-position). */
  eventHeroImageClassName?: string;
  /** Optional Tailwind classes for hero tint; defaults to {@link DEFAULT_EVENT_HERO_OVERLAY_CLASSNAME}. */
  eventHeroOverlayClassName?: string;
  candidateSortConfig: CandidateSortConfig;
  /** Platform status from this sport's event metadata. */
  eventStatus: (metadata: unknown) => EventStatus;
  /** Status label. Golf formats the raw tour status; other sports format the platform status. */
  formatEventStatus: (status: EventStatus, metadata: unknown) => string;
  eventStart: (metadata: unknown) => string | null;
  eventEnd: (metadata: unknown) => string | null;
  /** Build-time fallback when `GET /sports` omits `periodRules`. */
  periodRules: PeriodRules | null;
}
