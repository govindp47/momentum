import type {
  AchievementCriteria,
  CountChapterMode,
  CreateTrackingMethod,
} from "@/types/stride";

export type { AchievementCriteria } from "@/types/stride";

export interface JourneyMeasurements {
  method: CreateTrackingMethod;
  target: number;
  unit: string;
  hasTargetDate: boolean;
  chapterMode: CountChapterMode;
  chapterNames?: readonly string[];
}

export type CriterionKind = AchievementCriteria["kind"];

type GoalCriterion = Extract<
  AchievementCriteria,
  { kind: "progress" | "single_log" | "since_start" | "before_target" }
>;

export function acceptsCriterion(
  kind: CriterionKind,
  journey: JourneyMeasurements,
) {
  switch (kind) {
    case "single_log":
    case "personal_best":
      return journey.method === "quantity";
    case "before_target":
    case "ahead_of_schedule":
    case "on_pace":
      return journey.hasTargetDate;
    case "chapter":
      return journey.method === "count" && journey.chapterMode === "individual";
    case "chapter_sequence":
      return (
        journey.method === "count" &&
        journey.chapterMode === "individual" &&
        journey.target >= 2
      );
    default:
      return true;
  }
}

function hasValidGoal(
  criteria: GoalCriterion,
  journey: JourneyMeasurements,
  singleLog: boolean,
) {
  if (criteria.measure === "percent") return criteria.value <= 100;
  if (journey.method === "count" && !Number.isInteger(criteria.value))
    return false;
  return criteria.measure === "remaining"
    ? criteria.value < journey.target
    : singleLog || criteria.value <= journey.target;
}

export function criteriaError(
  criteria: AchievementCriteria,
  journey: JourneyMeasurements,
): string | undefined {
  if (!acceptsCriterion(criteria.kind, journey))
    return "This requirement needs a different tracking method, a target date, or individual chapters.";

  for (const [key, value] of Object.entries(criteria)) {
    if (typeof value !== "number") continue;
    if (
      !Number.isFinite(value) ||
      (key === "daysEarly" ? value < 0 : value <= 0)
    )
      return "Enter a valid positive value for each requirement.";
    if (
      !["value", "percent", "elapsedPercent"].includes(key) &&
      !Number.isSafeInteger(value)
    )
      return "Use whole numbers for counts and time windows.";
  }

  const finiteChapters =
    journey.method === "count" && journey.chapterMode === "individual";
  switch (criteria.kind) {
    case "progress":
    case "since_start":
    case "before_target":
    case "single_log":
      if (!hasValidGoal(criteria, journey, criteria.kind === "single_log"))
        return "Use a percentage up to 100% or an amount that fits your journey target.";
      break;
    case "ahead_of_schedule":
      if (criteria.percent > 100 || criteria.elapsedPercent >= criteria.percent)
        return "Set a progress percentage up to 100% and a smaller elapsed-time percentage.";
      break;
    case "weekly_rhythm":
      if (criteria.activeDays > 7)
        return "A week can have at most 7 active days.";
      if (
        finiteChapters &&
        criteria.activeDays * criteria.weeks > journey.target
      )
        return "The weekly rhythm needs more active days than there are chapters.";
      break;
    case "finish_active_days":
    case "comeback_activity":
      if (
        ("activeDays" in criteria ? criteria.activeDays : criteria.days) >
        criteria.windowDays
      )
        return "Active days cannot exceed the number of days in the window.";
      if (
        finiteChapters &&
        ("activeDays" in criteria ? criteria.activeDays : criteria.days) >
          journey.target
      )
        return "Active days cannot exceed the chapter count.";
      break;
    case "chapter":
      if (criteria.chapter > (journey.chapterNames?.length ?? journey.target))
        return "Choose a chapter in this journey.";
      break;
    case "chapter_sequence":
      if (
        criteria.firstChapter >= criteria.lastChapter ||
        criteria.lastChapter > (journey.chapterNames?.length ?? journey.target)
      )
        return "Choose a first chapter and a later last chapter in this journey.";
      break;
    case "activity":
    case "log_count":
      if (finiteChapters && criteria.count > journey.target)
        return "The activity count cannot exceed the chapter count.";
      break;
    case "finish_streak":
    case "comeback_streak":
      if (
        finiteChapters &&
        ("streakDays" in criteria ? criteria.streakDays : criteria.days) >
          journey.target
      )
        return "The streak cannot exceed the chapter count.";
      break;
    case "period_total":
      if (journey.method === "count" && !Number.isInteger(criteria.value))
        return "Use a whole number of chapters.";
      if (finiteChapters && criteria.value > journey.target)
        return "The amount cannot exceed the chapter count.";
      break;
  }
  return undefined;
}

const number = (value: number) =>
  value.toLocaleString(undefined, {
    maximumSignificantDigits: 21,
    notation:
      Math.abs(value) < 0.000001 || Math.abs(value) >= 1e15
        ? "scientific"
        : "standard",
  });
const plural = (count: number, word: string) =>
  `${number(count)} ${word}${count === 1 ? "" : "s"}`;

function describeGoal(goal: GoalCriterion, journey: JourneyMeasurements) {
  if (goal.measure === "percent") return `${number(goal.value)}% of the target`;
  if (goal.measure === "remaining")
    return `${number(goal.value)} ${journey.unit} or less remaining`;
  return `${number(goal.value)} ${journey.unit}`;
}

export function describeCriteria(
  criteria: AchievementCriteria,
  journey: JourneyMeasurements,
): string {
  const chapterName = (index: number) =>
    journey.chapterNames?.[index - 1] || `chapter ${index}`;
  switch (criteria.kind) {
    case "progress":
      return `Reach ${describeGoal(criteria, journey)}`;
    case "single_log":
      return `Reach ${describeGoal(criteria, journey)} in one entry`;
    case "activity":
      return `Make progress on ${criteria.count} ${criteria.pattern} ${criteria.period}${criteria.count === 1 ? "" : "s"}`;
    case "log_count":
      return `Record ${number(criteria.count)} progress ${criteria.count === 1 ? "entry" : "entries"}`;
    case "since_start":
      return `Reach ${describeGoal(criteria, journey)} in the first ${plural(criteria.days, "day")} (start date is day 1)`;
    case "before_target":
      return `Reach ${describeGoal(criteria, journey)} ${criteria.daysEarly ? `at least ${plural(criteria.daysEarly, "day")} before the target date` : "on or before the target date"}`;
    case "ahead_of_schedule":
      return `Reach ${criteria.percent}% before ${criteria.elapsedPercent}% of the planned time has elapsed`;
    case "on_pace":
      return `Meet the planned progress at the close of ${criteria.weeks} consecutive calendar ${criteria.weeks === 1 ? "week" : "weeks"} (Monday–Sunday)`;
    case "finish_active_days":
      return `Make progress on ${criteria.days} different ${criteria.days === 1 ? "day" : "days"} in the final ${plural(criteria.windowDays, "day")} through completion`;
    case "finish_streak":
      return `Finish while on a streak of at least ${plural(criteria.days, "day")}`;
    case "weekly_rhythm":
      return `Make progress on ${plural(criteria.activeDays, "day")} per week for ${criteria.weeks} consecutive ${criteria.weeks === 1 ? "week" : "weeks"}`;
    case "anniversary":
      return `Make progress on the ${plural(criteria.years, "year")} anniversary of the journey start`;
    case "personal_best":
      return `Beat your previous single-entry best ${plural(criteria.improvements, "time")}`;
    case "period_total":
      return `Log a total of ${number(criteria.value)} ${journey.unit} in a calendar ${criteria.period}`;
    case "comeback":
      return `Log progress after at least ${criteria.inactiveDays} inactive days`;
    case "comeback_streak":
      return `Start a ${criteria.streakDays}-day streak after at least ${criteria.inactiveDays} inactive days`;
    case "comeback_activity":
      return `After at least ${criteria.inactiveDays} inactive days, make progress on ${criteria.activeDays} different days in the first ${plural(criteria.windowDays, "day")} from your return`;
    case "chapter":
      return `Complete ${chapterName(criteria.chapter)}`;
    case "chapter_sequence":
      return `Complete ${chapterName(criteria.firstChapter)} through ${chapterName(criteria.lastChapter)} in order`;
  }
}
