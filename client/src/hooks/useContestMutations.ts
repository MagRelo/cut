import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuth } from "../contexts/AuthContext";
import { queryKeys } from "../utils/queryKeys";
import apiClient from "../utils/apiClient";
import {
  type Contest,
  type ContestDirectoryResponse,
  type CreateContestInput,
} from "../types/contest";
import { type ContestLineup } from "../types/lineup";
import { normalizeContestAddress } from "../utils/contestRoutes";

interface JoinContestParams {
  contestId: string;
  contestRouteKey: string;
  lineupId: string;
  entryId?: string;
}

interface LeaveContestParams {
  contestId: string;
  contestRouteKey: string;
  contestLineupId: string;
}

type DirectorySnapshot = Array<[readonly unknown[], ContestDirectoryResponse | undefined]>;

function lobbyQueryKey(routeKey: string, userId: string) {
  return queryKeys.contests.byLobbyRoute(normalizeContestAddress(routeKey), userId);
}

function snapshotDirectoryCaches(queryClient: QueryClient): DirectorySnapshot {
  return queryClient.getQueriesData<ContestDirectoryResponse>({
    queryKey: [...queryKeys.contests.all, "directory"],
  });
}

function contestMatchesRoute(entry: Contest, routeKey: string): boolean {
  const normalized = normalizeContestAddress(routeKey);
  if (entry.id === routeKey || entry.id === normalized) return true;
  if (entry.address && normalizeContestAddress(entry.address) === normalized) return true;
  return false;
}

function patchDirectoryContestLineups(
  queryClient: QueryClient,
  contestRouteKey: string,
  updateLineups: (lineups: ContestLineup[] | undefined) => ContestLineup[] | undefined,
  countDelta: number,
): void {
  const sections = ["upcoming", "live", "past"] as const;

  for (const [key, data] of snapshotDirectoryCaches(queryClient)) {
    if (!data) continue;
    let changed = false;
    const next: ContestDirectoryResponse = {
      upcoming: data.upcoming,
      live: data.live,
      past: data.past,
    };

    for (const section of sections) {
      next[section] = data[section].map((group) => {
        const contestIndex = group.contests.findIndex((entry) =>
          contestMatchesRoute(entry, contestRouteKey),
        );
        if (contestIndex < 0) return group;
        changed = true;
        const contests = [...group.contests];
        const contest = contests[contestIndex]!;
        const previousCount = contest._count?.contestLineups ?? contest.contestLineups?.length ?? 0;
        contests[contestIndex] = {
          ...contest,
          contestLineups: updateLineups(contest.contestLineups),
          _count: { contestLineups: Math.max(0, previousCount + countDelta) },
        };
        return { ...group, contests };
      });
    }

    if (changed) {
      queryClient.setQueryData(key, next);
    }
  }
}

function restoreDirectoryCaches(queryClient: QueryClient, snapshot: DirectorySnapshot): void {
  for (const [key, data] of snapshot) {
    queryClient.setQueryData(key, data);
  }
}

export function useCreateContest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: CreateContestInput) => {
      const { settings, transactionId, address, ...rest } = params;
      return await apiClient.post<{ ok: true; contestId: string; address: string | null }>("/contests", {
        ...rest,
        ...(transactionId ? { transactionHash: transactionId } : {}),
        ...(address ? { address } : {}),
        endDate: settings.expiryTimestamp * 1000,
        settings,
      });
    },

    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.contests.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.contests.byEvent(variables.eventId, variables.chainId),
      });
    },

    onError: (err) => {
      console.error("Failed to create contest:", err);
    },
  });
}

export function useJoinContest() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ contestId, lineupId, entryId }: JoinContestParams) => {
      return await apiClient.post<Contest>(`/contests/${contestId}/entries`, {
        lineupId,
        entryId,
      });
    },

    onMutate: async ({ contestRouteKey, contestId, lineupId }) => {
      const viewerId = user?.id;
      if (!viewerId) return;
      const lobbyKey = lobbyQueryKey(contestRouteKey, viewerId);
      await queryClient.cancelQueries({ queryKey: lobbyKey });
      await queryClient.cancelQueries({
        queryKey: [...queryKeys.contests.all, "directory"],
      });

      const previousLobby = queryClient.getQueryData<Contest>(lobbyKey);
      const previousDirectories = snapshotDirectoryCaches(queryClient);

      const optimisticLineup: ContestLineup = {
        id: `temp-${Date.now()}`,
        contestId,
        lineupId,
        userId: "",
        status: "ACTIVE",
        position: 0,
        score: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      if (previousLobby) {
        queryClient.setQueryData<Contest>(lobbyKey, {
          ...previousLobby,
          contestLineups: [...(previousLobby.contestLineups || []), optimisticLineup],
        });
      }

      patchDirectoryContestLineups(
        queryClient,
        contestRouteKey,
        (lineups) => [...(lineups || []), optimisticLineup],
        1,
      );

      return { previousLobby, previousDirectories, lobbyKey };
    },

    onError: (err, _vars, context) => {
      console.error("Failed to join contest:", err);
      if (!context) return;
      if (context.previousLobby) {
        queryClient.setQueryData(context.lobbyKey, context.previousLobby);
      }
      restoreDirectoryCaches(queryClient, context.previousDirectories);
    },

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.contests.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.lineups.all });
      queryClient.invalidateQueries({ queryKey: [...queryKeys.user.all, "contests"] });
      queryClient.invalidateQueries({ queryKey: [...queryKeys.user.all, "transactions"] });
    },
  });
}

export function useLeaveContest() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ contestId, contestLineupId }: LeaveContestParams) => {
      return await apiClient.delete<Contest>(`/contests/${contestId}/entries/${contestLineupId}`);
    },

    onMutate: async ({ contestRouteKey, contestLineupId }) => {
      const viewerId = user?.id;
      if (!viewerId) return;
      const lobbyKey = lobbyQueryKey(contestRouteKey, viewerId);
      await queryClient.cancelQueries({ queryKey: lobbyKey });
      await queryClient.cancelQueries({
        queryKey: [...queryKeys.contests.all, "directory"],
      });

      const previousLobby = queryClient.getQueryData<Contest>(lobbyKey);
      const previousDirectories = snapshotDirectoryCaches(queryClient);

      if (previousLobby) {
        queryClient.setQueryData<Contest>(lobbyKey, {
          ...previousLobby,
          contestLineups: (previousLobby.contestLineups || []).filter(
            (lineup) => lineup.id !== contestLineupId,
          ),
        });
      }

      patchDirectoryContestLineups(
        queryClient,
        contestRouteKey,
        (lineups) => (lineups || []).filter((lineup) => lineup.id !== contestLineupId),
        -1,
      );

      return { previousLobby, previousDirectories, lobbyKey };
    },

    onError: (err, _vars, context) => {
      console.error("Failed to leave contest:", err);
      if (!context) return;
      if (context.previousLobby) {
        queryClient.setQueryData(context.lobbyKey, context.previousLobby);
      }
      restoreDirectoryCaches(queryClient, context.previousDirectories);
    },

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.contests.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.lineups.all });
      queryClient.invalidateQueries({ queryKey: [...queryKeys.user.all, "contests"] });
      queryClient.invalidateQueries({ queryKey: [...queryKeys.user.all, "transactions"] });
    },
  });
}

export function useDeleteLeagueContest(leagueId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (contestId: string) => {
      return await apiClient.delete<{ success: boolean }>(`/contests/${contestId}`);
    },

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.userGroups.all, "contests"],
        predicate: (query) => query.queryKey.at(-1) === leagueId,
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.contests.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.lineups.all });
    },

    onError: (err) => {
      console.error("Failed to delete contest:", err);
    },
  });
}

export function useContestActions() {
  const create = useCreateContest();
  const join = useJoinContest();
  const leave = useLeaveContest();

  return {
    create,
    join,
    leave,
    isLoading: create.isPending || join.isPending || leave.isPending,
  };
}
