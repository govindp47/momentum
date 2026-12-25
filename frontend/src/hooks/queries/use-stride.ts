/**
 * TanStack Query hooks for all Stride server state.
 *
 * Query key conventions:
 *   ["stride", "journeys"]
 *   ["stride", "journeys", { status }]
 *   ["stride", "journey", journeyId]
 *   ["stride", "journey", journeyId, "milestones"]
 *   ["stride", "journey", journeyId, "progress", { limit, startDate, endDate }]
 *   ["stride", "journey", journeyId, "stats", { range, startDate, endDate }]
 *   ["stride", "journey", journeyId, "calendar", year]
 *   ["stride", "achievements"]
 *   ["stride", "achievements", journeyId]
 *
 * Date values ("YYYY-MM-DD") are transported as plain strings.
 * Use `formatLocalDate` / `todayLocalDate` (re-exported from this file) to
 * build local date strings safely — never use `new Date("YYYY-MM-DD")` which
 * shifts by timezone.
 *
 * Journey and progress writes invalidate the journey's queries, journey lists,
 * badge lists, Moments, and the Momentum dashboard.
 */

import { useEffect, useState } from "react";
import {
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { strideApi } from "@/api/stride";
import { DASHBOARD_QUERY_KEY_BASE } from "./use-dashboard";
import { momentsKeys } from "./use-moments";
import type {
  StrideInsightsParams,
  AchievementResponse,
  CalendarResponse,
  DateRangePreset,
  ExportJsonResponse,
  JourneyAnalyticsResponse,
  JourneyAchievementDetailsResponse,
  JourneyCreateRequest,
  JourneyResponse,
  JourneyUpdateRequest,
  MilestoneCompletionRequest,
  MilestoneCreateRequest,
  MilestoneReorderRequest,
  MilestoneResponse,
  MilestoneUpdateRequest,
  ProgressCreateRequest,
  ProgressEventResponse,
  ProgressUpdateRequest,
} from "@/types/stride";

// ---------------------------------------------------------------------------
// Date utilities (re-exported so Stride pages don't need separate imports)
// ---------------------------------------------------------------------------

/**
 * Format a Date object as "YYYY-MM-DD" in local time.
 * Never passes the Date through ISO string parsing which shifts timezone.
 */
export function formatLocalDate(d: Date): string {
  const year = String(d.getFullYear()).padStart(4, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Return today's date as "YYYY-MM-DD" in local time. */
export function todayLocalDate(): string {
  return formatLocalDate(new Date());
}

// ---------------------------------------------------------------------------
// Query key factory
// ---------------------------------------------------------------------------

export const strideKeys = {
  /** Root prefix — use for broad invalidation of all Stride queries. */
  all: ["stride"] as const,

  activityHistory: () => ["stride", "activity-history"] as const,

  // Journeys list (optionally filtered by status)
  journeys: (status?: JourneyResponse["status"]) =>
    status !== undefined
      ? (["stride", "journeys", { status }] as const)
      : (["stride", "journeys"] as const),

  connectedJourneys: (journeyId: number) =>
    ["stride", "journeys", "connected", journeyId] as const,

  // Single journey
  journey: (journeyId: number) => ["stride", "journey", journeyId] as const,

  // Milestones for a journey
  milestones: (journeyId: number) =>
    ["stride", "journey", journeyId, "milestones"] as const,

  // Progress history for a journey (optionally scoped by query params)
  progress: (
    journeyId: number,
    params?: { limit?: number; startDate?: string; endDate?: string },
  ) =>
    params !== undefined
      ? (["stride", "journey", journeyId, "progress", params] as const)
      : (["stride", "journey", journeyId, "progress"] as const),

  // Analytics / stats for a journey (optionally scoped by range)
  stats: (
    journeyId: number,
    params?: {
      range?: DateRangePreset;
      startDate?: string;
      endDate?: string;
    },
  ) =>
    params !== undefined
      ? (["stride", "journey", journeyId, "stats", params] as const)
      : (["stride", "journey", journeyId, "stats"] as const),

  // Calendar activity for a journey + year
  calendar: (journeyId: number, year: number) =>
    ["stride", "journey", journeyId, "calendar", year] as const,

  achievementDetails: (journeyId: number | undefined) =>
    ["stride", "journey", journeyId, "achievement-details"] as const,

  // All achievements (optionally scoped by journey)
  achievements: (journeyId?: number, includeLocked = false) =>
    journeyId !== undefined
      ? includeLocked
        ? (["stride", "achievements", journeyId, "include-locked"] as const)
        : (["stride", "achievements", journeyId] as const)
      : (["stride", "achievements"] as const),
} as const;

// ---------------------------------------------------------------------------
// Invalidation helpers (used internally by mutations)
// ---------------------------------------------------------------------------

function invalidateAchievementRewards(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  void queryClient.invalidateQueries({ queryKey: strideKeys.achievements() });
  void queryClient.invalidateQueries({ queryKey: momentsKeys.all });
}

function invalidateAfterJourneyMutation(
  queryClient: ReturnType<typeof useQueryClient>,
  journeyId: number,
) {
  void queryClient.invalidateQueries({ queryKey: strideKeys.journeys() });
  void queryClient.invalidateQueries({
    queryKey: strideKeys.activityHistory(),
  });
  void queryClient.invalidateQueries({
    queryKey: strideKeys.journey(journeyId),
  });
  void queryClient.invalidateQueries({ queryKey: [DASHBOARD_QUERY_KEY_BASE] });
  invalidateAchievementRewards(queryClient);
}

// ---------------------------------------------------------------------------
// Journeys — queries
// ---------------------------------------------------------------------------

/**
 * List journeys, optionally filtered by status.
 * When status is omitted, returns journeys in all statuses.
 */
export function useJourneys(status?: JourneyResponse["status"]) {
  return useQuery<JourneyResponse[], Error>({
    queryKey: strideKeys.journeys(status),
    queryFn: () => strideApi.listJourneys(status),
  });
}

/** Fetch a single journey by numeric ID. */
export function useJourney(journeyId: number) {
  return useQuery<JourneyResponse, Error>({
    queryKey: strideKeys.journey(journeyId),
    queryFn: () => strideApi.getJourney(journeyId),
    enabled: journeyId > 0,
  });
}

export function useConnectedJourneys(journeyId: number) {
  return useQuery<JourneyResponse[], Error>({
    queryKey: strideKeys.connectedJourneys(journeyId),
    queryFn: () => strideApi.listConnectedJourneys(journeyId),
    enabled: journeyId > 0,
  });
}

// ---------------------------------------------------------------------------
// Journeys — mutations
// ---------------------------------------------------------------------------

/** Create a new journey. Invalidates all journey lists on success. */
export function useCreateJourney() {
  const queryClient = useQueryClient();

  return useMutation<JourneyResponse, Error, JourneyCreateRequest>({
    mutationFn: (payload) => strideApi.createJourney(payload),
    onSuccess: (journey) => {
      invalidateAfterJourneyMutation(queryClient, journey.id);
    },
  });
}

/** Update journey metadata. Invalidates affected caches on success. */
export function useUpdateJourney() {
  const queryClient = useQueryClient();

  return useMutation<
    JourneyResponse,
    Error,
    { journeyId: number; payload: JourneyUpdateRequest }
  >({
    mutationFn: ({ journeyId, payload }) =>
      strideApi.updateJourney(journeyId, payload),
    onSuccess: (journey) => {
      invalidateAfterJourneyMutation(queryClient, journey.id);
    },
  });
}

function useJourneyLifecycleMutation(
  mutationFn: (journeyId: number) => Promise<JourneyResponse>,
) {
  const queryClient = useQueryClient();

  return useMutation<JourneyResponse, Error, number>({
    mutationFn,
    onSuccess: (journey, journeyId) => {
      queryClient.setQueryData(strideKeys.journey(journeyId), journey);
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

/** Start a planned journey. */
export function useStartJourney() {
  return useJourneyLifecycleMutation((journeyId) =>
    strideApi.startJourney(journeyId),
  );
}

export function useRestartJourney() {
  const queryClient = useQueryClient();

  return useMutation<JourneyResponse, Error, number>({
    mutationFn: strideApi.restartJourney,
    onSuccess: (journey, sourceId) => {
      queryClient.setQueryData(strideKeys.journey(journey.id), journey);
      invalidateAfterJourneyMutation(queryClient, journey.id);
      void queryClient.invalidateQueries({
        queryKey: strideKeys.journey(sourceId),
        exact: true,
      });
    },
  });
}

/** Pause an active journey. */
export function usePauseJourney() {
  return useJourneyLifecycleMutation((journeyId) =>
    strideApi.pauseJourney(journeyId),
  );
}

/** Resume a paused journey. */
export function useResumeJourney() {
  return useJourneyLifecycleMutation((journeyId) =>
    strideApi.resumeJourney(journeyId),
  );
}

/** Archive a journey. */
export function useArchiveJourney() {
  return useJourneyLifecycleMutation((journeyId) =>
    strideApi.archiveJourney(journeyId),
  );
}

/** Restore an archived journey to paused or completed. */
export function useRestoreJourney() {
  return useJourneyLifecycleMutation((journeyId) =>
    strideApi.restoreJourney(journeyId),
  );
}

// ---------------------------------------------------------------------------
// Milestones — queries
// ---------------------------------------------------------------------------

/** Fetch all milestones for a journey, ordered by position. */
export function useJourneyMilestones(journeyId: number | undefined) {
  return useQuery<MilestoneResponse[], Error>({
    queryKey: strideKeys.milestones(journeyId ?? 0),
    queryFn: () => strideApi.listMilestones(journeyId!),
    enabled: journeyId !== undefined,
  });
}

// ---------------------------------------------------------------------------
// Milestones — mutations
// ---------------------------------------------------------------------------

/** Add a milestone to a journey. */
export function useCreateMilestone() {
  const queryClient = useQueryClient();

  return useMutation<
    MilestoneResponse,
    Error,
    { journeyId: number; payload: MilestoneCreateRequest }
  >({
    mutationFn: ({ journeyId, payload }) =>
      strideApi.createMilestone(journeyId, payload),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

/** Update a milestone's name or description. */
export function useUpdateMilestone() {
  const queryClient = useQueryClient();

  return useMutation<
    MilestoneResponse,
    Error,
    {
      journeyId: number;
      milestoneId: number;
      payload: MilestoneUpdateRequest;
    }
  >({
    mutationFn: ({ journeyId, milestoneId, payload }) =>
      strideApi.updateMilestone(journeyId, milestoneId, payload),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

/** Delete a milestone. */
export function useDeleteMilestone() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { journeyId: number; milestoneId: number }>({
    mutationFn: ({ journeyId, milestoneId }) =>
      strideApi.deleteMilestone(journeyId, milestoneId),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

/** Reorder milestones within a journey by providing a complete ordered list of IDs. */
export function useReorderMilestones() {
  const queryClient = useQueryClient();

  return useMutation<
    void,
    Error,
    { journeyId: number; payload: MilestoneReorderRequest }
  >({
    mutationFn: ({ journeyId, payload }) =>
      strideApi.reorderMilestones(journeyId, payload),
    onSuccess: (_data, { journeyId }) => {
      void queryClient.invalidateQueries({
        queryKey: strideKeys.milestones(journeyId),
      });
    },
  });
}

/** Complete a milestone (records a milestone_completed progress event). */
export function useCompleteMilestone() {
  const queryClient = useQueryClient();

  return useMutation<
    ProgressEventResponse,
    Error,
    {
      journeyId: number;
      milestoneId: number;
      payload: MilestoneCompletionRequest;
    }
  >({
    mutationFn: ({ journeyId, milestoneId, payload }) =>
      strideApi.completeMilestone(journeyId, milestoneId, payload),
    onSuccess: (_data, { journeyId }) => {
      // Milestone completion affects both milestones and progress caches.
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

/** Reopen a completed milestone. */
export function useReopenMilestone() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { journeyId: number; milestoneId: number }>({
    mutationFn: ({ journeyId, milestoneId }) =>
      strideApi.reopenMilestone(journeyId, milestoneId),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

// ---------------------------------------------------------------------------
// Progress — queries
// ---------------------------------------------------------------------------

/**
 * Fetch progress history for a journey.
 *
 * @param journeyId - Journey numeric ID.
 * @param params    - Optional filter: limit (1–500), startDate/endDate "YYYY-MM-DD".
 */
export function useProgressHistory(
  journeyId: number,
  params?: { limit?: number; startDate?: string; endDate?: string },
) {
  return useQuery<ProgressEventResponse[], Error>({
    queryKey: strideKeys.progress(journeyId, params),
    queryFn: () => strideApi.getProgressHistory(journeyId, params),
    enabled: journeyId > 0,
  });
}

export function useStrideActivityHistory(
  start: string,
  end: string,
  timezone: string,
) {
  return useInfiniteQuery({
    queryKey: [...strideKeys.activityHistory(), start, end, timezone],
    queryFn: ({ pageParam }) =>
      strideApi.getActivity(start, end, timezone, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.next_offset ?? undefined,
  });
}

/** Roll the active page over at local midnight, including after device sleep. */
export function useStrideDay() {
  const [day, setDay] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = new Date();
      setDay((current) =>
        formatLocalDate(current) === formatLocalDate(now) &&
        current.getTimezoneOffset() === now.getTimezoneOffset()
          ? current
          : now,
      );
      const nextDay = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      );
      timer = window.setTimeout(refresh, nextDay.getTime() - now.getTime());
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return day;
}

export function useDailyFocus(day: string, timezone: string) {
  return useQuery({
    queryKey: [...strideKeys.activityHistory(), "today", day, timezone],
    queryFn: () => strideApi.getDailyFocus(day, timezone),
  });
}

export function useStrideInsights(params: StrideInsightsParams) {
  return useQuery({
    queryKey: [...strideKeys.activityHistory(), "insights", params],
    queryFn: () => strideApi.getInsights(params),
  });
}

export function useStrideActivityCalendar(
  timezone: string,
  referenceYear: number,
  year?: number,
) {
  return useQuery({
    queryKey: [
      ...strideKeys.activityHistory(),
      "calendar",
      timezone,
      referenceYear,
      year,
    ],
    queryFn: () => strideApi.getActivityCalendar(timezone, referenceYear, year),
  });
}

export function useJourneyFullHistory(journeyId: number) {
  return useQuery({
    queryKey: [...strideKeys.journey(journeyId), "full-history"],
    enabled: journeyId > 0,
    queryFn: () => strideApi.getCheckpoints(journeyId),
  });
}

export function useJourneyActivityYears(journeyId: number) {
  return useQuery({
    queryKey: [...strideKeys.journey(journeyId), "activity-years"],
    enabled: journeyId > 0,
    queryFn: () => strideApi.getActivityYears(journeyId),
  });
}

export function usePreviewJourneyRewind() {
  return useMutation({
    mutationFn: ({
      journeyId,
      eventId,
    }: {
      journeyId: number;
      eventId: number;
    }) => strideApi.previewRewind(journeyId, eventId),
  });
}

// ---------------------------------------------------------------------------
// Progress — mutations
// ---------------------------------------------------------------------------

/** Log a progress event for a journey. */
export interface LogProgressSubmission {
  journeyId: number;
  payload: ProgressCreateRequest;
  operationId: string;
}

export function useLogProgress() {
  const queryClient = useQueryClient();

  return useMutation<ProgressEventResponse, Error, LogProgressSubmission>({
    mutationFn: ({ journeyId, payload, operationId }) =>
      strideApi.logProgress(journeyId, payload, operationId),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

/** Update a progress event. */
export function useUpdateProgressEvent() {
  const queryClient = useQueryClient();

  return useMutation<
    ProgressEventResponse,
    Error,
    {
      eventId: number;
      journeyId: number;
      payload: ProgressUpdateRequest;
    }
  >({
    mutationFn: ({ eventId, payload }) =>
      strideApi.updateProgressEvent(eventId, payload),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

/** Delete a progress event. */
export function useDeleteProgressEvent() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { eventId: number; journeyId: number }>({
    mutationFn: ({ eventId }) => strideApi.deleteProgressEvent(eventId),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

export function useEditJourneyCheckpoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      journeyId,
      eventId,
      payload,
    }: {
      journeyId: number;
      eventId: number;
      payload: ProgressUpdateRequest;
    }) => strideApi.editCheckpoint(journeyId, eventId, payload),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

export function useRewindJourneyProgress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      journeyId,
      eventId,
      eventIds,
    }: {
      journeyId: number;
      eventId: number;
      eventIds: number[];
    }) => strideApi.rewindProgress(journeyId, eventId, { event_ids: eventIds }),
    onSuccess: (_data, { journeyId }) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

// ---------------------------------------------------------------------------
// Statistics / analytics — queries
// ---------------------------------------------------------------------------

/**
 * Fetch full journey analytics (progress summary, streak, pace, date-range stats).
 *
 * Supply either `range` (preset name) OR `startDate`/`endDate`, not both.
 * When no params are supplied, the backend returns all-time stats.
 */
export function useJourneyStats(
  journeyId: number,
  params?: {
    range?: DateRangePreset;
    startDate?: string;
    endDate?: string;
  },
) {
  return useQuery<JourneyAnalyticsResponse, Error>({
    queryKey: strideKeys.stats(journeyId, params),
    queryFn: () => strideApi.getJourneyStats(journeyId, params),
    enabled: journeyId > 0,
  });
}

// ---------------------------------------------------------------------------
// Calendar / activity — queries
// ---------------------------------------------------------------------------

/**
 * Fetch daily activity calendar for a journey and year.
 *
 * @param journeyId - Journey numeric ID.
 * @param year      - 4-digit year (1900–9999). Defaults to the current year.
 */
export function useJourneyCalendar(
  journeyId: number,
  year: number = new Date().getFullYear(),
) {
  return useQuery<CalendarResponse, Error>({
    queryKey: strideKeys.calendar(journeyId, year),
    queryFn: () => strideApi.getCalendar(journeyId, year),
    enabled: journeyId > 0 && year >= 1900 && year <= 9999,
  });
}

// ---------------------------------------------------------------------------
// Achievements — queries
// ---------------------------------------------------------------------------

function achievementDetailOptions(journeyId?: number) {
  return queryOptions<JourneyAchievementDetailsResponse, Error>({
    queryKey: strideKeys.achievementDetails(journeyId),
    queryFn: () => strideApi.getAchievementDetails(journeyId!),
    enabled:
      journeyId !== undefined &&
      Number.isSafeInteger(journeyId) &&
      journeyId > 0,
  });
}

/** Fetch one journey's boost, configured criteria, and active postings. */
export function useAchievementDetails(journeyId?: number) {
  return useQuery(achievementDetailOptions(journeyId));
}

export function useRefreshAchievements() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (journeyId) => strideApi.refreshAchievements(journeyId),
    onSuccess: (_data, journeyId) => {
      invalidateAfterJourneyMutation(queryClient, journeyId);
    },
  });
}

function achievementOptions(journeyId?: number, includeLocked = false) {
  return queryOptions<AchievementResponse[], Error>({
    queryKey: strideKeys.achievements(journeyId, includeLocked),
    queryFn: () => strideApi.getAchievements(journeyId, includeLocked),
  });
}

/** Fetch achievements across all journeys or for one journey. */
export function useAchievements(journeyId?: number, includeLocked = false) {
  return useQuery(achievementOptions(journeyId, includeLocked));
}

export function useAchievementCollection() {
  return useQuery({
    queryKey: [...strideKeys.achievements(), "collection"],
    queryFn: () => strideApi.getAchievementCollection(),
  });
}

export function useReviewJourneyAchievements() {
  return useMutation({ mutationFn: strideApi.reviewJourneyAchievements });
}

export function useAchievementPreview(
  journeyId: number,
  steps: (number | undefined)[],
) {
  return useQuery({
    queryKey: [...strideKeys.journey(journeyId), "achievement-preview", steps],
    queryFn: () => strideApi.getAchievementPreview(journeyId, steps),
    enabled: journeyId > 0 && steps.length > 0,
  });
}

// ---------------------------------------------------------------------------
// Export — queries
// ---------------------------------------------------------------------------

/**
 * Fetch JSON export data.
 * The response contains a `content` string (raw JSON) and a `journey_count`.
 * Parsing the content string is the responsibility of the consumer.
 *
 * @param journeyId - Optional journey numeric ID to export a single journey.
 */
export function useExportJson(journeyId?: number) {
  return useQuery<ExportJsonResponse, Error>({
    queryKey:
      journeyId !== undefined
        ? (["stride", "export", "json", journeyId] as const)
        : (["stride", "export", "json"] as const),
    queryFn: () => strideApi.exportJson(journeyId),
    // Export data should not be refetched automatically.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    enabled: false, // caller triggers via refetch()
  });
}

export function useExportCsv() {
  return useQuery({
    queryKey: ["stride", "export", "csv"],
    queryFn: () => strideApi.exportCsv(),
    staleTime: Infinity,
    gcTime: 0,
    enabled: false,
  });
}
