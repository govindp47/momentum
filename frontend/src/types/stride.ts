/**
 * TypeScript types for the Momentum Stride API.
 *
 * All field names and types match the backend Pydantic schemas exactly:
 *   src/momentum/stride/api/schemas.py
 *   src/momentum/stride/domain/models.py
 *   src/momentum/stride/domain/enums.py
 *
 * - Date-only fields are ISO-8601 date strings "YYYY-MM-DD".
 * - Datetime fields are ISO-8601 strings with timezone offset.
 * - `percentage` in ProgressSummaryResponse is 0..100 (as returned by the backend).
 * - Enum values are the Python StrEnum string values.
 *
 * UI-only concerns (icons, labels, formatting) belong in presentation components,
 * not here.
 */

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

/**
 * How a journey tracks its progress.
 * Matches TrackingMethod StrEnum.
 */
export type TrackingMethod = "milestone" | "count" | "quantity" | "duration";
export type CreateTrackingMethod = "count" | "quantity";

export type JourneyCategory =
  | "health_fitness"
  | "mind_wellbeing"
  | "learning_skills"
  | "career_business"
  | "money_finance"
  | "relationships_family"
  | "home_lifestyle"
  | "creative_projects"
  | "travel_adventure"
  | "community_contribution";

export type CountChapterMode = "individual" | "repeating";
export type AchievementCondition =
  "total_progress" | "streak_days" | "single_log";
export type AchievementStone =
  "lodestar" | "crucible" | "verdure" | "tidemark" | "emberwake" | "concord";

/**
 * Lifecycle state of a journey.
 * Matches JourneyStatus StrEnum.
 */
export type JourneyStatus =
  "planned" | "active" | "paused" | "completed" | "archived";

/**
 * Completion state of a milestone.
 * Matches MilestoneStatus StrEnum.
 */
export type MilestoneStatus = "pending" | "completed";

/**
 * Classification of a progress event.
 * Matches EventType StrEnum.
 */
export type EventType = "progress" | "milestone_completed";

/**
 * Preset date range names accepted by the backend stats endpoints.
 * These are the exact string values the backend recognises.
 */
export type DateRangePreset =
  | "all"
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "this-month"
  | "last-month"
  | "this-year"
  | "last-year";

// ---------------------------------------------------------------------------
// Journey
// ---------------------------------------------------------------------------

/** Full journey representation returned by the API. */
export interface JourneyResponse {
  id: number;
  name: string;
  /** Position in the restart group, or null for a standalone journey. */
  run_number: number | null;
  description: string;
  category: JourneyCategory;
  tracking_method: TrackingMethod;
  target_value: number;
  unit: string | null;
  status: JourneyStatus;
  /** ISO date string "YYYY-MM-DD" */
  start_date: string;
  /** ISO datetime string, or null until the journey is started */
  started_at: string | null;
  /** ISO date string "YYYY-MM-DD" or null */
  target_date: string | null;
  /** ISO datetime string */
  created_at: string;
  /** ISO datetime string */
  updated_at: string;
  is_active: boolean;
  is_paused: boolean;
  is_completed: boolean;
  is_archived: boolean;
  is_milestone_based: boolean;
  is_count_based: boolean;
  is_quantity_based: boolean;
  is_duration_based: boolean;
  accepts_progress: boolean;
  quick_add_values: number[];
  chapter_mode: CountChapterMode | null;
  chapter_blueprint: string | null;
}

type Period = "day" | "week" | "month";
type Measure = "amount" | "percent";
type Goal = { value: number; measure: Measure };

export type AchievementCriteria =
  | { kind: "progress"; value: number; measure: Measure | "remaining" }
  | ({ kind: "single_log" } & Goal)
  | {
      kind: "activity";
      count: number;
      period: Period;
      pattern: "distinct" | "consecutive";
    }
  | { kind: "log_count"; count: number }
  | ({ kind: "since_start"; days: number } & Goal)
  | ({ kind: "before_target"; daysEarly: number } & Goal)
  | { kind: "ahead_of_schedule"; percent: number; elapsedPercent: number }
  | { kind: "on_pace"; weeks: number }
  | { kind: "finish_active_days"; days: number; windowDays: number }
  | { kind: "finish_streak"; days: number }
  | { kind: "weekly_rhythm"; activeDays: number; weeks: number }
  | { kind: "anniversary"; years: number }
  | { kind: "personal_best"; improvements: number }
  | { kind: "period_total"; value: number; period: Period }
  | { kind: "comeback"; inactiveDays: number }
  | { kind: "comeback_streak"; inactiveDays: number; streakDays: number }
  | {
      kind: "comeback_activity";
      inactiveDays: number;
      activeDays: number;
      windowDays: number;
    }
  | { kind: "chapter"; chapter: number }
  | { kind: "chapter_sequence"; firstChapter: number; lastChapter: number };

export interface CatalogAchievementCreateRequest {
  title: string;
  description?: string;
  stone: AchievementStone;
  criteria: AchievementCriteria;
}

export type AchievementCreateRequest =
  | (Omit<CatalogAchievementCreateRequest, "criteria"> & {
      condition: AchievementCondition;
      threshold: number;
      criteria?: never;
    })
  | (CatalogAchievementCreateRequest & {
      condition?: never;
      threshold?: never;
    });

/** Request body for POST /stride/journeys. */
export interface JourneyCreateRequest {
  name: string;
  description?: string;
  category: JourneyCategory;
  tracking_method: CreateTrackingMethod;
  /** Must be > 0 */
  target_value: number;
  unit?: string | null;
  /** ISO date string "YYYY-MM-DD" */
  start_date?: string | null;
  /** ISO date string "YYYY-MM-DD" */
  target_date?: string | null;
  quick_add_values?: number[] | null;
  chapter_mode?: CountChapterMode | null;
  chapter_names?: string[] | null;
  chapter_blueprint?: string | null;
  achievements?: AchievementCreateRequest[] | null;
}

/** Request body for PATCH /stride/journeys/{journey}. */
export interface JourneyUpdateRequest {
  name?: string | null;
  description?: string | null;
  /** Must be > 0 */
  target_value?: number | null;
  unit?: string | null;
  clear_unit?: boolean;
  /** ISO date string "YYYY-MM-DD" */
  target_date?: string | null;
  clear_target_date?: boolean;
  category?: JourneyCategory;
  start_date?: string;
  quick_add_values?: number[];
  chapter_blueprint?: string;
  chapter_titles?: Record<number, string>;
  confirm_history_impact?: boolean;
}

// ---------------------------------------------------------------------------
// Milestone
// ---------------------------------------------------------------------------

/** Milestone representation returned by the API. */
export interface MilestoneResponse {
  id: number;
  journey_id: number;
  name: string;
  description: string;
  position: number;
  target_value: number | null;
  unit: string | null;
  status: MilestoneStatus;
  /** ISO datetime string */
  created_at: string;
  /** ISO datetime string or null */
  completed_at: string | null;
  is_completed: boolean;
  is_pending: boolean;
}

/** Request body for POST /stride/journeys/{journey}/milestones. */
export interface MilestoneCreateRequest {
  name: string;
  description?: string;
  /** 1-based position; appended to end when omitted. */
  position?: number | null;
}

/** Request body for PATCH /stride/journeys/{journey}/milestones/{milestone_id}. */
export interface MilestoneUpdateRequest {
  name?: string | null;
  description?: string | null;
}

/** Request body for POST /stride/journeys/{journey}/milestones/reorder. */
export interface MilestoneReorderRequest {
  ordered_ids: number[];
}

/** Request body for POST /stride/journeys/{journey}/milestones/{milestone_id}/complete. */
export interface MilestoneCompletionRequest {
  /** ISO datetime string; defaults to now when omitted. */
  occurred_at?: string | null;
  note?: string | null;
}

// ---------------------------------------------------------------------------
// Progress events
// ---------------------------------------------------------------------------

/** Progress event representation returned by the API. */
export interface ProgressEventResponse {
  id: number;
  journey_id: number;
  milestone_id: number | null;
  event_type: EventType;
  value: number | null;
  duration_seconds: number | null;
  /** ISO datetime string */
  occurred_at: string;
  note: string | null;
  /** ISO datetime string */
  created_at: string;
}

/** Request body for POST /stride/journeys/{journey}/progress. */
export interface ProgressCreateRequest {
  value?: number | null;
  /** Must be > 0 */
  duration_seconds?: number | null;
  /** ISO datetime string; defaults to now when omitted. */
  occurred_at?: string | null;
  note?: string | null;
  milestone_id?: number | null;
}

/** Request body for PATCH /stride/progress/{event_id}. */
export interface ProgressUpdateRequest {
  value?: number | null;
  clear_value?: boolean;
  /** Must be > 0 */
  duration_seconds?: number | null;
  clear_duration?: boolean;
  /** ISO datetime string */
  occurred_at?: string | null;
  note?: string | null;
  clear_note?: boolean;
}

export interface RewindProgressRequest {
  event_ids: number[];
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

/** Current journey progress summary. */
export interface ProgressSummaryResponse {
  journey: JourneyResponse;
  current_value: number;
  target_value: number;
  remaining: number;
  /** 0..100 — this IS a percentage as returned by the backend. */
  percentage: number;
  event_count: number;
  milestones_completed: number;
  milestones_total: number;
}

/** Journey streak information. */
export interface StreakResponse {
  current_streak: number;
  longest_streak: number;
  active_days: number;
  /** ISO date string "YYYY-MM-DD" or null */
  last_active_date: string | null;
}

/** Journey pace and trajectory information. */
export interface PaceResponse {
  days_elapsed: number;
  days_remaining: number | null;
  actual_daily_rate: number;
  required_daily_rate: number | null;
  /** ISO date string "YYYY-MM-DD" or null */
  projected_completion_date: string | null;
  is_on_pace: boolean | null;
}

/** Statistics for a journey over a selected date range. */
export interface JourneyStatsResponse {
  journey: JourneyResponse;
  total_value: number;
  event_count: number;
  active_days: number;
  average_per_event: number;
  average_per_active_day: number;
  best_day_value: number;
  /** ISO date string "YYYY-MM-DD" or null */
  best_day_date: string | null;
  period_label: string;
}

/** Complete journey analytics: progress + streak + pace + stats. */
export interface JourneyAnalyticsResponse {
  progress: ProgressSummaryResponse;
  streak: StreakResponse;
  pace: PaceResponse;
  stats: JourneyStatsResponse;
}

// ---------------------------------------------------------------------------
// Calendar / activity
// ---------------------------------------------------------------------------

/** Aggregated activity for a single calendar day. */
export interface DailyActivityResponse {
  /** ISO date string "YYYY-MM-DD" */
  date: string;
  total_value: number;
  total_duration_seconds: number;
  event_count: number;
  event_type: EventType;
}

/** Calendar activity response for a full year. */
export interface CalendarResponse {
  year: number;
  journey: JourneyResponse;
  activity: DailyActivityResponse[];
}

export interface TrailEntryResponse {
  id: string;
  journey: Pick<JourneyResponse, "id" | "name" | "category" | "unit">;
  day: string;
  title: string | null;
  event: ProgressEventResponse | null;
  milestone_name: string | null;
  achievements: number;
  moments: number;
}

export interface TrailPageResponse {
  entries: TrailEntryResponse[];
  count: number;
  achievements: number;
  moments: number;
  next_offset: number | null;
}

export interface TrailCalendarResponse {
  year: number;
  years: number[];
  entries: TrailEntryResponse[];
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

/** Derived motivational achievement. */
export interface AchievementResponse {
  key: string;
  title: string;
  description: string;
  journey_id: number | null;
  journey_name: string | null;
  /** ISO datetime string or null */
  unlocked_at: string | null;
  is_unlocked: boolean;
  stone: AchievementStone;
  condition: AchievementCondition | null;
  threshold: number | null;
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/** JSON export response from GET /api/v1/stride/export/json. */
export interface ExportJsonResponse {
  journey_count: number;
  /** JSON-encoded export content as a string. */
  content: string;
}

export interface JourneyAchievementDetailsResponse {
  journey_id: number;
  boost: {
    policy_version: number;
    boost_bps: number;
    achievement_moments: number;
    current_value: number;
    target_value: number;
  };
  achievements: AchievementDetailResponse[];
}

export interface CollectionTrophyResponse {
  award: AchievementResponse;
  detail: AchievementDetailResponse | null;
  earned_at: string | null;
}

export interface AchievementDetailResponse {
  id: number;
  key: string;
  title: string;
  description: string;
  stone: AchievementStone;
  position: number;
  created_at: string;
  criterion:
    | { version: 1; kind: AchievementCondition; threshold: number }
    | { version: 2; criteria: AchievementCriteria; chapter_ids: number[] };
  progress: {
    value: number;
    target: number;
    weekly_activity?: { week_start: string; value: number; target: number };
  };
  completed_at: string | null;
  completion_event_id: number | null;
  moment_transaction_id: number | null;
  moments_earned: number;
}

export interface ActivityTotals {
  active_days: number;
  logs: number;
  journeys: number;
  milestones: number;
  achievements: number;
  moments: number;
  longest_run: number;
  best_day: string | null;
}

export interface ActivityPeriod {
  start: string;
  end: string;
  totals: ActivityTotals;
}

export interface JourneySlice {
  journey: JourneyResponse;
  totals: ActivityTotals;
  previous_days: number;
  value: number;
  previous_value: number;
  best_value: number;
  best_date: string | null;
  daily: Record<string, number>;
}

export interface TrendPoint {
  day: string;
  active_days: number;
  logs: number;
  moments: number;
}

export interface StrideInsightsResponse {
  trend: TrendPoint[];
  previous_trend: TrendPoint[];
  current: ActivityPeriod;
  previous: ActivityPeriod;
  years: number[];
  months: ActivityPeriod[];
  weekdays: number[];
  rhythm: number[][];
  days: Record<string, ActivityTotals>;
  journeys: JourneySlice[];
}

export interface DailyFocusResponse {
  closest_award: {
    title: string;
    stone: AchievementStone;
    value: number;
    target: number;
  } | null;
  progress: ProgressSummaryResponse;
  streak: StreakResponse;
  pace: PaceResponse;
  next_milestone: string | null;
  today_value: number;
  today_logs: number;
  recent_days: number[];
  priority: "due" | "streak" | "pace" | "start" | "resume" | "logged";
}

export interface StrideInsightsParams {
  start_date: string;
  end_date: string;
  timezone: string;
  reference_date: string;
  year: number;
  journey_id?: number;
  active_only: boolean;
}
