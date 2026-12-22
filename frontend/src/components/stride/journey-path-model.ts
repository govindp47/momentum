import { formatValue } from "@/components/stride/journey-card";
import type {
  AchievementDetailResponse,
  JourneyResponse,
  MilestoneResponse,
  ProgressEventResponse,
  ProgressSummaryResponse,
} from "@/types/stride";

export interface JourneyStep {
  key: string;
  title: string;
  detail?: string;
  event?: ProgressEventResponse;
  date?: string;
  milestoneId?: number;
  recorded?: boolean;
}

const finishStep: JourneyStep = { key: "finish", title: "Finish line" };

export function buildJourneyPath(
  journey: JourneyResponse,
  progress: ProgressSummaryResponse,
  milestones: MilestoneResponse[],
  events: ProgressEventResponse[],
) {
  const namedSteps =
    journey.chapter_mode === "individual" || journey.is_milestone_based;
  const repeating = journey.is_count_based && !namedSteps;
  const finished =
    journey.is_completed ||
    (!journey.accepts_progress && progress.remaining <= 0);
  const steps = events.map((event, index): JourneyStep => ({
    key: `entry-${index + 1}`,
    title: repeating
      ? journey.chapter_blueprint || "Practice round"
      : journey.is_duration_based
        ? "Time invested"
        : "Ground gained",
    ...(repeating ? { detail: `Round ${formatValue(index + 1)}` } : {}),
    event,
    date: event.occurred_at,
    recorded: true,
  }));

  if (namedSteps) {
    const chapterEvents = new Map(
      events.map((event) => [event.milestone_id, event]),
    );
    const chapters = milestones.map((milestone): JourneyStep => {
      const event = chapterEvents.get(milestone.id);
      return {
        key: `chapter-${milestone.id}`,
        title: milestone.name,
        detail: milestone.description,
        milestoneId: milestone.id,
        recorded: milestone.is_completed || Boolean(event),
        ...(event ? { event } : {}),
        ...(milestone.completed_at ? { date: milestone.completed_at } : {}),
      };
    });
    const previous =
      chapters.find(
        (chapter) => chapter.event?.id === events.at(-1)?.id && chapter.event,
      ) ??
      chapters
        .filter((chapter) => chapter.recorded)
        .sort((a, b) => Date.parse(b.date ?? "") - Date.parse(a.date ?? ""))[0];
    const pending = finished
      ? []
      : chapters.filter((chapter) => !chapter.recorded);
    return {
      previous,
      current: pending[0],
      upcoming: pending[1],
      steps: chapters,
    };
  }

  const nextIndex = steps.length + 1;
  if (finished || (repeating && progress.remaining <= 0)) {
    return {
      previous: steps.at(-1),
      current: undefined,
      upcoming: undefined,
      steps,
    };
  }
  if (repeating) {
    const round = (index: number): JourneyStep => ({
      key: `entry-${index}`,
      title: journey.chapter_blueprint || "Practice round",
      detail: `Round ${formatValue(index)}`,
    });
    const target = Math.max(
      nextIndex,
      nextIndex + Math.ceil(progress.remaining) - 1,
    );
    const current = round(nextIndex);
    const upcoming = nextIndex < target ? round(nextIndex + 1) : undefined;
    // Far-future repetitions share a row so large targets remain scrollable.
    const lastExpanded = Math.min(target, nextIndex + 99);
    for (let index = nextIndex; index <= lastExpanded; index++)
      steps.push(round(index));
    if (lastExpanded < target) {
      steps.push({
        key: "remaining-chapters",
        title: journey.chapter_blueprint || "Practice rounds",
        detail: `Rounds ${formatValue(lastExpanded + 1)}–${formatValue(target)}`,
      });
    }
    return { previous: steps[nextIndex - 2], current, upcoming, steps };
  }

  const unit = journey.is_duration_based ? "h" : journey.unit;
  const current = {
    key: `entry-${nextIndex}`,
    title: journey.is_duration_based ? "Make time" : "Build momentum",
    detail:
      progress.remaining > 0
        ? `${formatValue(progress.remaining)}${unit ? ` ${unit}` : ""} to the finish`
        : "Goal reached",
  };
  const upcoming = {
    key: `entry-${nextIndex + 1}`,
    title: journey.is_duration_based ? "Another session" : "The next push",
  };
  const previous = steps.at(-1);
  steps.push(current, upcoming);
  if (progress.remaining > 0)
    steps.push({
      ...finishStep,
      detail: `${formatValue(progress.target_value)}${unit ? ` ${unit}` : ""}`,
    });
  return { previous, current, upcoming, steps };
}

export function projectStepAchievements(
  journey: JourneyResponse,
  progress: ProgressSummaryResponse,
  events: ProgressEventResponse[],
  achievements: AchievementDetailResponse[],
  current: JourneyStep | undefined,
  upcoming: JourneyStep | undefined,
) {
  const projections = {
    current: [] as AchievementDetailResponse[],
    upcoming: [] as AchievementDetailResponse[],
  };
  const amount = journey.is_duration_based
    ? 1 / 3600
    : (journey.quick_add_values[0] ?? 1);
  const chapterOrder = events.map((event) => event.milestone_id);
  const projectedChapterOrder = [...chapterOrder, current?.milestoneId];
  for (const achievement of achievements) {
    if (achievement.completed_at) continue;
    if (
      current &&
      couldUnlock(
        achievement,
        current,
        amount,
        progress.current_value,
        events.length,
        chapterOrder,
      )
    ) {
      projections.current.push(achievement);
    } else if (
      upcoming &&
      couldUnlock(
        achievement,
        upcoming,
        amount,
        progress.current_value + amount,
        events.length + 1,
        projectedChapterOrder,
      )
    ) {
      projections.upcoming.push(achievement);
    } else if (
      current &&
      (journey.is_quantity_based || journey.is_duration_based)
    ) {
      const { criterion, progress: criterionProgress } = achievement;
      const kind =
        criterion.version === 1 ? criterion.kind : criterion.criteria.kind;
      if (
        ((kind === "progress" || kind === "total_progress") &&
          criterionProgress.target > progress.current_value) ||
        kind === "single_log"
      ) {
        projections.current.push(achievement);
      }
    }
  }
  return projections;
}

function couldUnlock(
  achievement: AchievementDetailResponse,
  step: JourneyStep,
  amount: number,
  before: number,
  logCount: number,
  chapterOrder: (number | null | undefined)[],
) {
  const { criterion, progress } = achievement;
  const reachesTarget =
    before < progress.target && before + amount >= progress.target;
  if (criterion.version === 1) {
    if (criterion.kind === "total_progress") return reachesTarget;
    return criterion.kind === "single_log" && amount >= progress.target;
  }

  switch (criterion.criteria.kind) {
    case "progress":
      return reachesTarget;
    case "single_log":
      return amount >= progress.target;
    case "log_count":
      return logCount + 1 === progress.target;
    case "chapter":
      return criterion.chapter_ids[0] === step.milestoneId;
    case "chapter_sequence": {
      const finalChapter = criterion.chapter_ids.at(-1);
      if (finalChapter === undefined || finalChapter !== step.milestoneId)
        return false;
      let matched = 0;
      for (const id of chapterOrder) {
        if (criterion.chapter_ids[matched] === id) matched++;
      }
      return matched === criterion.chapter_ids.length - 1;
    }
    default:
      return false;
  }
}
