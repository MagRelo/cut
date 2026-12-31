import React, { useMemo, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "../common/Button";
import { type Contest } from "../../types/contest";
import type { AuthUser } from "../../contexts/AuthContext";
import type { ContestLineup, PlatformLineupListItem } from "../../types/lineup";
import { useAuth } from "../../contexts/AuthContext";
import { useLineupData } from "../../hooks/useLineupData";
import { useContestLineupEntry } from "../../hooks/useContestLineupEntry";
import { useSportRosterRules } from "../../hooks/useSportRosterRules";
import { eventDisplayNameFromMetadata } from "../../lib/eventMetadata";
import { eventStatusForSport } from "../../sports/eventPresentation";
import { readContestSurfaces } from "../../lib/contestSurfaces";
import {
  CONTEST_LINEUP_CAP,
  canEditEnteredLineupForContest,
  canEditLineupForContest,
} from "../../lib/lineupEditable";
import { ErrorMessage } from "../common/ErrorMessage";
import { PageSection } from "../layout/PageSection";
import { SignInPrompt } from "../auth/SignInPrompt";
import { LineupContestCard, LineupContestCardLoading } from "../lineup/LineupContestCard";
import { GuestLineupPicker } from "../lineup/GuestLineupPicker";
import { CandidatePicker } from "./CandidatePicker";
import { ContestLineupJoinActions } from "../contest/ContestLineupJoinActions";
import { lineupsCopyableIntoContest, lineupsForContestPanel } from "../../lib/lineupContestScope";
import { lineupPickLastNames } from "../../lib/lineupUtils";

function contestLineupForCard(
  row: PlatformLineupListItem,
  user: AuthUser,
  contestId: string,
): ContestLineup {
  const forContest = row.contestLineups.find((entry) => entry.contestId === contestId);
  if (forContest) {
    return {
      ...forContest,
      lineup: row,
      lineupId: row.id,
      user: forContest.user ?? (user as unknown as ContestLineup["user"]),
    };
  }
  return {
    id: row.id,
    contestId: row.contestId ?? contestId,
    userId: user.id,
    lineupId: row.id,
    position: 0,
    score: row.score,
    status: "ACTIVE",
    lineup: row,
    user: user as unknown as ContestLineup["user"],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export interface EventLineupsPanelProps {
  contest: Contest;
  sportId: string;
  eventId: string;
  eventMetadata?: unknown;
  isAuthenticated: boolean;
  /** On-chain `ContestController.state` from the lobby snapshot. */
  contestStateOnChain?: number;
}

export const EventLineupsPanel: React.FC<EventLineupsPanelProps> = ({
  contest,
  sportId,
  eventId,
  eventMetadata,
  isAuthenticated,
  contestStateOnChain,
}) => {
  const { loading: isAuthLoading, user } = useAuth();
  const rosterRules = useSportRosterRules(sportId);
  const {
    lineups,
    lineupError,
    isLoading: isLineupsLoading,
    createLineup,
    cloneLineup,
  } = useLineupData({
    eventId,
  });
  const contestEntry = useContestLineupEntry(contest);
  const [isCreating, setIsCreating] = useState(false);
  const [starterOpen, setStarterOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [copyingLineupId, setCopyingLineupId] = useState<string | null>(null);

  const eventStatus = useMemo(
    () => eventStatusForSport(sportId, eventMetadata),
    [sportId, eventMetadata],
  );
  const contestSurfaces = useMemo(
    () =>
      readContestSurfaces(contest.status, contestStateOnChain),
    [contest.status, contestStateOnChain],
  );
  const displayEventName = useMemo(
    () => eventDisplayNameFromMetadata(eventMetadata),
    [eventMetadata],
  );

  const listItems = useMemo(
    () => lineupsForContestPanel(lineups, contest.id),
    [lineups, contest.id],
  );
  const enteredCount = listItems.filter((row) =>
    row.contestLineups.some((entry) => entry.contestId === contest.id),
  ).length;
  const joinWindowOpen = canEditLineupForContest(contest.status, contestStateOnChain);
  const canCreateLineup = joinWindowOpen && enteredCount < CONTEST_LINEUP_CAP;
  const enteredCardsEditable = canEditEnteredLineupForContest(
    contest.status,
    contestStateOnChain,
    eventStatus,
  );
  const copyableLineups = useMemo(
    () => lineupsCopyableIntoContest(lineups, contest.id),
    [lineups, contest.id],
  );
  const hasLineups = listItems.length > 0;
  const showCreatePanel = canCreateLineup && !isAuthLoading && !isLineupsLoading;
  const isCreateBusy = isCreating || copyingLineupId !== null;

  const handleCreateLineup = () => {
    if (isCreating) return;
    setCreateError(null);
    setStarterOpen(true);
  };

  const handleStartLineup = async (eventParticipantId: string) => {
    if (isCreating) return;
    setIsCreating(true);
    setCreateError(null);
    try {
      await createLineup(eventId, [eventParticipantId], contest.id);
      setStarterOpen(false);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Failed to create lineup");
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyFromLineup = async (sourceLineupId: string) => {
    if (copyingLineupId) return;
    const source = copyableLineups.find((row) => row.id === sourceLineupId);
    if (!source) return;

    setCopyingLineupId(sourceLineupId);
    setCreateError(null);
    try {
      await cloneLineup(sourceLineupId, eventId, contest.id);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Failed to copy lineup");
    } finally {
      setCopyingLineupId(null);
    }
  };

  const createLineupPanel = showCreatePanel ? (
    <div className="rounded-sm border border-slate-300 bg-gray-50 p-4">
      <p className="font-display text-base font-semibold text-gray-900">Create lineup</p>
      <p className="mt-1 font-display text-sm leading-relaxed text-gray-600">
        {hasLineups ? (
          "Start a new lineup or copy picks from one you entered in another contest."
        ) : (
          <>
            Pick at least one player for{" "}
            <span className="font-medium text-gray-800">{displayEventName}</span>. You can enter
            with a short lineup and add more later.
          </>
        )}
      </p>

      <div className="mt-4">
        <Button type="button" onClick={() => void handleCreateLineup()} disabled={isCreateBusy}>
          <PlusIcon className="h-4 w-4 shrink-0" aria-hidden />
          {isCreating ? "Creating…" : "New lineup"}
        </Button>
      </div>

      {copyableLineups.length > 0 ? (
        <div className="mt-4">
          <p className="font-display text-xs font-medium uppercase tracking-wide text-gray-500">
            Or copy from another contest
          </p>
          <ul className="mt-2 divide-y divide-slate-300 overflow-hidden rounded border border-slate-300 bg-white">
            {copyableLineups.map((row) => {
              const players = lineupPickLastNames(row);
              const isCopying = copyingLineupId === row.id;
              return (
                <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-medium text-gray-900">{row.name}</p>
                    {players.length > 0 ? (
                      <p className="mt-0.5 font-display text-xs leading-relaxed text-gray-600">
                        {players.join(", ")}
                      </p>
                    ) : (
                      <p className="mt-0.5 font-display text-xs text-gray-500">
                        No players selected
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="compact"
                    onClick={() => void handleCopyFromLineup(row.id)}
                    disabled={isCreateBusy || players.length === 0}
                  >
                    {isCopying ? "Copying…" : "Copy"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  ) : null;

  if (!isAuthenticated) {
    return (
      <div className="overflow-hidden rounded-sm border border-slate-300 shadow-md">
        <GuestLineupPicker
          sportId={sportId}
          eventId={eventId}
          eventStatus={eventStatus}
          eventMetadata={eventMetadata}
        />
        <div className="border-t border-slate-300 bg-slate-50 px-3 py-4">
          <SignInPrompt action="save your lineup" className="mx-auto" />
        </div>
      </div>
    );
  }

  if ((isAuthLoading && !user) || isLineupsLoading || !rosterRules) {
    return (
      <div className="overflow-hidden rounded-sm border border-slate-300 shadow-md">
        <LineupContestCardLoading slotCount={rosterRules?.slotCount} />
      </div>
    );
  }

  if (lineupError) {
    return <ErrorMessage message={lineupError} />;
  }

  if (!user) {
    return <ErrorMessage message="Sign in to view lineups." />;
  }

  const entryError =
    contestEntry.validationError ||
    contestEntry.submissionError ||
    contestEntry.serverError ||
    contestEntry.transactionError;

  return (
    <div className="space-y-4">
      {createError ? <ErrorMessage message={createError} /> : null}
      {entryError ? <ErrorMessage message={entryError} /> : null}

      {hasLineups ? (
        <div className="space-y-4">
          {listItems.map((row) => {
            const entered = row.contestLineups.some((entry) => entry.contestId === contest.id);
            const cardEditable = entered ? enteredCardsEditable : joinWindowOpen;
            return (
            <div
              key={row.id}
              className="overflow-hidden rounded-sm border border-slate-300 shadow-md"
            >
              <LineupContestCard
                lineup={contestLineupForCard(row, user, contest.id)}
                contestId={contest.id}
                isEditable={cardEditable}
                isEntered={entered}
                sportId={sportId}
                eventId={eventId}
                eventStatus={eventStatus}
                eventMetadata={eventMetadata}
                isEventEditable={cardEditable}
                pickPopularity={contest.pickPopularity}
                contestStatus={contest.status}
              />
              <ContestLineupJoinActions
                contest={contest}
                lineupId={row.id}
                entry={contestEntry}
                contestStateOnChain={contestStateOnChain}
              />
            </div>
            );
          })}
          {createLineupPanel}
        </div>
      ) : (
        createLineupPanel
      )}

      <CandidatePicker
        sportId={sportId}
        eventId={eventId}
        isOpen={starterOpen}
        onClose={() => {
          if (!isCreating) setStarterOpen(false);
        }}
        selectedEventParticipantIds={[]}
        onSelect={(eventParticipantId) => void handleStartLineup(eventParticipantId)}
        isSaving={isCreating}
        saveError={createError}
      />

      {!canCreateLineup && !hasLineups ? (
        <PageSection>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-lg text-gray-600">🏌️</span>
            <div className="font-display text-lg font-semibold text-gray-900">
              Contest {contestSurfaces.joinStatus}
            </div>
          </div>
          <p className="text-sm text-gray-600">
            Lineups can only be created or edited while this contest is open for entry.
          </p>
          <Button to="/contests" className="mt-3">
            Browse Contests
          </Button>
        </PageSection>
      ) : null}
    </div>
  );
};
