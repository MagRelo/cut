import React from "react";
import type { CandidateRowProps } from "@cut/sport-sdk/ui";
import type { EventStatus } from "@cut/sport-sdk";
import { useOptionalEventScope } from "../../contexts/EventScopeContext";
import { CandidateSelectedOverlay } from "../../components/platform/CandidateSelectedOverlay";
import { CandidateSelectionCard } from "./CandidateSelectionCard";
import { GolfParticipantRow } from "./ParticipantRow";
import { golfHolesRemaining, GOLF_PICK_FLOOR_HOLES } from "@cut/sport-pga-golf";
import { parseGolfCandidateMetadata, parseGolfEventMetadata } from "./utils";

function golfPickUnavailable(
  candidate: CandidateRowProps["candidate"],
  status: EventStatus | undefined,
  eventMetadata: unknown,
): boolean {
  if (status !== "LIVE") return false;
  const meta = parseGolfCandidateMetadata(candidate);
  const period = parseGolfEventMetadata(eventMetadata).currentPeriod ?? 1;
  return golfHolesRemaining(meta.scoreData, period) < GOLF_PICK_FLOOR_HOLES;
}

function pickerLiveStatus(status: EventStatus): EventStatus {
  return status === "COMPLETE" ? "COMPLETE" : "LIVE";
}

function LivePickerCandidateRow({
  candidate,
  onSelect,
  isSelected = false,
  disabled = false,
  status,
  eventMetadata,
}: CandidateRowProps) {
  const resolvedStatus = pickerLiveStatus(status ?? "LIVE");

  const row = (
    <GolfParticipantRow
      candidate={candidate}
      status={resolvedStatus}
      eventMetadata={eventMetadata}
      onClick={disabled ? undefined : onSelect}
    />
  );

  return (
    <div
      className={`border-b border-slate-300 px-3 py-2.5 ${
        isSelected ? "bg-blue-50" : onSelect && !disabled ? "hover:bg-gray-50" : ""
      } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
    >
      {row}
    </div>
  );
}

export const GolfCandidateRow: React.FC<CandidateRowProps> = (props) => {
  const { onSelect, isSelected = false, disabled = false, candidate, status, eventMetadata } =
    props;
  const scope = useOptionalEventScope();
  const resolvedStatus = status ?? scope?.status ?? "SCHEDULED";
  const resolvedMetadata = eventMetadata ?? scope?.metadata;
  const unavailable = golfPickUnavailable(candidate, resolvedStatus, resolvedMetadata);
  const rowDisabled = disabled || unavailable;

  if (resolvedStatus === "LIVE" || resolvedStatus === "COMPLETE") {
    return (
      <LivePickerCandidateRow
        {...props}
        status={resolvedStatus}
        eventMetadata={resolvedMetadata}
        disabled={rowDisabled}
      />
    );
  }

  if (!onSelect) {
    return <CandidateSelectionCard candidate={candidate} />;
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      className={`relative w-full rounded-sm text-left transition-all ${
        disabled ? "cursor-not-allowed opacity-60" : ""
      }`}
    >
      {isSelected ? <CandidateSelectedOverlay /> : null}
      <CandidateSelectionCard candidate={candidate} />
    </button>
  );
};
