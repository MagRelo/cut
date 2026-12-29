import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from "@headlessui/react";
import { type Contest, type TimelineData } from "../../../types/contest";
import { type ContestLobbyViewModel } from "../../../types/contestLobby";
import { ErrorMessage } from "../../common/ErrorMessage";
import { ContestEventScopeProvider } from "../../../contexts/EventScopeContext";
import { useContestEvent } from "../../../hooks/useContestEvent";
import { useContestMentionBadge } from "../../../hooks/useContestMentionBadge";
import { useStreamFeedsSession } from "../../../hooks/useStreamFeedsSession";
import { tabButtonClassName, tabListClassName } from "../../../lib/tabStyles";
import {
  EventCardImage,
  eventCardBodyClassName,
  eventCardSoloClassName,
  useEventCardHeroImage,
} from "../../platform/EventCardFrame";
import { EventLineupsPanel } from "../../platform/EventLineupsPanel";
import { SportEventHeader } from "../../platform/SportEventHeader";
import { ContestCard } from "../ContestCard";
import { ContestPayoutsModal } from "../ContestPayoutsModal";
import { ContestResultsPanel } from "../ContestResultsPanel";
import { ContestFeedPanel } from "./ContestFeedPanel";
import { ContestPrimaryTab } from "./ContestPrimaryTab";
import { ContestPredictionsPanel } from "./ContestPredictionsPanel";

export interface ContestLobbyViewProps {
  contest: Contest;
  viewModel: ContestLobbyViewModel;
  currentUserId?: string;
  isAuthenticated: boolean;
  /** True while placeholder handoff data is shown and the lobby fetch is still in flight. */
  isContestDataPending?: boolean;
  timelineData?: TimelineData;
  isTimelineLoading?: boolean;
  contestStateOnChain?: number;
}

/** True when dropping a temporary min-height would not pull the window upward. */
function canReleasePanelMinHeight(wrapper: HTMLElement, lockedHeight: number): boolean {
  const inner = wrapper.firstElementChild;
  if (!(inner instanceof HTMLElement)) return false;
  const innerHeight = inner.offsetHeight;
  if (innerHeight >= lockedHeight) return true;
  const excess = lockedHeight - innerHeight;
  const maxScrollIfReleased = document.documentElement.scrollHeight - excess - window.innerHeight;
  return window.scrollY <= maxScrollIfReleased + 1;
}

function tabIndexFromQuery(
  tab: string | null,
  layout: ContestLobbyViewModel["layout"],
): number | null {
  if (tab === "lineups" && layout.showLineupsTab) return layout.lineupsTabIndex;
  if (tab === "contest") return layout.contestTabIndex;
  if (tab === "pool" && layout.showPredictionsTab) return layout.predictionsTabIndex;
  if (tab === "feed" && layout.showFeedTab) return layout.feedTabIndex;
  if (tab === "results" && layout.showResultsTab) return layout.resultsTabIndex;
  return null;
}

export const ContestLobbyView: React.FC<ContestLobbyViewProps> = ({
  contest,
  viewModel,
  currentUserId,
  isAuthenticated,
  isContestDataPending = false,
  timelineData,
  isTimelineLoading = false,
  contestStateOnChain,
}) => {
  const [searchParams] = useSearchParams();
  const initialTabIndex = useMemo(() => {
    const fromQuery = tabIndexFromQuery(searchParams.get("tab"), viewModel.layout);
    return fromQuery ?? viewModel.layout.defaultTabIndex;
  }, [searchParams, viewModel.layout]);

  const [selectedIndex, setSelectedIndex] = useState(initialTabIndex);
  const panelsRef = useRef<HTMLDivElement>(null);
  const [panelMinHeight, setPanelMinHeight] = useState<number | null>(null);

  useEffect(() => {
    setSelectedIndex(initialTabIndex);
  }, [viewModel.layout.layoutKey, initialTabIndex]);

  useLayoutEffect(() => {
    const wrapper = panelsRef.current;
    if (!wrapper || panelMinHeight == null) return;

    const releaseIfSafe = () => {
      if (canReleasePanelMinHeight(wrapper, panelMinHeight)) {
        setPanelMinHeight(null);
      }
    };

    releaseIfSafe();
    const inner = wrapper.firstElementChild;
    if (!(inner instanceof HTMLElement)) return;
    const observer = new ResizeObserver(releaseIfSafe);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [selectedIndex, panelMinHeight]);

  const { client: streamClient } = useStreamFeedsSession();
  const { unreadCount, markContestMentionsRead } = useContestMentionBadge(streamClient, contest.id);

  const handleTabChange = (index: number) => {
    if (index === selectedIndex) return;
    const height = panelsRef.current?.offsetHeight ?? 0;
    setPanelMinHeight(height > 0 ? height : null);
    setSelectedIndex(index);
  };

  // Mark contest mentions read whenever the Feed tab is showing (including
  // landing on it / staying on it when new unread arrives). Tab onChange alone
  // misses re-clicks and default selection.
  useEffect(() => {
    if (!viewModel.layout.showFeedTab || selectedIndex !== viewModel.layout.feedTabIndex) {
      return;
    }
    void markContestMentionsRead();
  }, [
    selectedIndex,
    viewModel.layout.showFeedTab,
    viewModel.layout.feedTabIndex,
    markContestMentionsRead,
  ]);

  const hasUnreadMentions = unreadCount > 0;

  const fieldSportId = contest.event?.sportId;

  const [isPayoutsModalOpen, setIsPayoutsModalOpen] = useState(false);
  const { eventShell, error: eventError } = useContestEvent(contest);
  const heroImage = useEventCardHeroImage(fieldSportId, eventShell);

  return (
    <ContestEventScopeProvider contest={contest}>
      <section className="shadow-sm">
        {fieldSportId && eventShell && heroImage ? (
          <EventCardImage sportId={fieldSportId} event={eventShell} />
        ) : null}
        <div className={heroImage ? eventCardBodyClassName : eventCardSoloClassName}>
          {eventError ? (
            <div className="px-4 pt-3">
              <ErrorMessage message={eventError.message} />
            </div>
          ) : null}
          {fieldSportId && eventShell ? (
            <>
              <SportEventHeader
                sportId={fieldSportId}
                event={eventShell}
                summarySurface="content"
              />
              <div className="mx-4 border-t border-slate-200" />
            </>
          ) : null}

          <div className="px-4 py-2.5">
            <ContestCard
              contest={contest}
              linkUserGroup
              showPotIcon={viewModel.phase !== "settled"}
              onPotClick={
                viewModel.phase === "settled" ? undefined : () => setIsPayoutsModalOpen(true)
              }
            />
          </div>

          <TabGroup
            selectedIndex={selectedIndex}
            onChange={handleTabChange}
            key={viewModel.layout.layoutKey}
          >
            <TabList className={tabListClassName()}>
              {viewModel.layout.showLineupsTab ? (
                <Tab
                  className={({ selected }: { selected: boolean }) => tabButtonClassName(selected)}
                >
                  Lineups
                </Tab>
              ) : null}
              <Tab
                className={({ selected }: { selected: boolean }) => tabButtonClassName(selected)}
              >
                Contest
              </Tab>
              {viewModel.layout.showPredictionsTab ? (
                <Tab
                  className={({ selected }: { selected: boolean }) => tabButtonClassName(selected)}
                >
                  Winner Pool
                </Tab>
              ) : null}
              {viewModel.layout.showFeedTab ? (
                <Tab
                  className={({ selected }: { selected: boolean }) => tabButtonClassName(selected)}
                >
                  <span className="inline-flex items-center justify-center gap-1.5">
                    {hasUnreadMentions ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500"
                      />
                    ) : null}
                    Commentary
                    {hasUnreadMentions ? <span className="sr-only">, unread mentions</span> : null}
                  </span>
                </Tab>
              ) : null}
              {viewModel.layout.showResultsTab ? (
                <Tab
                  className={({ selected }: { selected: boolean }) => tabButtonClassName(selected)}
                >
                  Results
                </Tab>
              ) : null}
            </TabList>

            <div
              ref={panelsRef}
              style={panelMinHeight != null ? { minHeight: panelMinHeight } : undefined}
            >
              <TabPanels>
                {viewModel.layout.showLineupsTab && fieldSportId ? (
                  <TabPanel className="p-4 focus:outline-none">
                    <EventLineupsPanel
                      contest={contest}
                      sportId={fieldSportId}
                      eventId={contest.eventId}
                      eventMetadata={contest.event?.metadata}
                      isAuthenticated={isAuthenticated}
                      contestStateOnChain={contestStateOnChain}
                    />
                  </TabPanel>
                ) : null}

                <TabPanel className="p-4 focus:outline-none">
                  <ContestPrimaryTab
                    contest={contest}
                    mode={viewModel.primary.mode}
                    entryListOpensModal={viewModel.primary.entryListOpensModal}
                    currentUserId={currentUserId}
                    isContestDataPending={isContestDataPending}
                    timelineData={timelineData}
                    isTimelineLoading={isTimelineLoading}
                  />
                </TabPanel>

                {viewModel.layout.showPredictionsTab ? (
                  <TabPanel className="p-4 focus:outline-none">
                    <ContestPredictionsPanel
                      contest={contest}
                      mode={viewModel.predictions.mode}
                      placeWagerTabLocked={viewModel.predictions.placeWagerTabLocked}
                    />
                  </TabPanel>
                ) : null}

                {viewModel.layout.showFeedTab ? (
                  <TabPanel unmount={false} className="p-4 focus:outline-none">
                    <ContestFeedPanel
                      contest={contest}
                      streamClient={streamClient}
                      currentUserId={currentUserId}
                      isLoading={isContestDataPending}
                    />
                  </TabPanel>
                ) : null}

                {viewModel.layout.showResultsTab ? (
                  <TabPanel className="p-4 focus:outline-none">
                    <ContestResultsPanel contest={contest} isLoading={isContestDataPending} />
                  </TabPanel>
                ) : null}
              </TabPanels>
            </div>
          </TabGroup>
        </div>

        {viewModel.phase !== "settled" ? (
          <ContestPayoutsModal
            isOpen={isPayoutsModalOpen}
            onClose={() => setIsPayoutsModalOpen(false)}
            contest={contest}
          />
        ) : null}
      </section>
    </ContestEventScopeProvider>
  );
};
