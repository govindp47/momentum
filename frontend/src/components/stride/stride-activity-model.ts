import { parseISO } from "date-fns";
import {
  formatLocalDate,
  type StrideActivityHistory,
} from "@/hooks/queries/use-stride";
import type { MomentPostingResponse } from "@/types/moments";
import type {
  JourneyAchievementDetailsResponse,
  ProgressEventResponse,
} from "@/types/stride";

type ActivityJourney = StrideActivityHistory["journeys"][number]["journey"];

export interface ActivityEntry {
  id: string;
  journey: ActivityJourney;
  occurredAt: Date;
  day: string;
  title: string;
  note?: string | null;
  achievements: number;
  moments: number;
}

export function buildActivity(
  history: StrideActivityHistory,
  details: JourneyAchievementDetailsResponse[],
  postings: MomentPostingResponse[],
) {
  const entries: ActivityEntry[] = [];
  const journeys = new Map(
    history.journeys.map(({ journey }) => [journey.id, journey]),
  );
  const bySource = new Map<string, ActivityEntry>();

  function add(
    journey: ActivityJourney,
    id: string,
    stamp: string,
    title: string,
  ) {
    const occurredAt = parseISO(stamp);
    const entry: ActivityEntry = {
      id,
      journey,
      occurredAt,
      day: formatLocalDate(occurredAt),
      title,
      achievements: 0,
      moments: 0,
    };
    entries.push(entry);
    return entry;
  }

  for (const { journey, milestones, progress_events } of history.journeys) {
    const milestoneNames = new Map(
      milestones.map(({ id, name }) => [id, name]),
    );
    for (const event of progress_events) {
      const milestone =
        event.milestone_id === null
          ? undefined
          : milestoneNames.get(event.milestone_id);
      const title = progressTitle(event, journey.unit, milestone);
      const key = `journey:${journey.id}:progress_event:${event.id}`;
      const entry = add(journey, key, event.occurred_at, title);
      entry.note = event.note;
      bySource.set(key, entry);
      if (event.milestone_id !== null) {
        bySource.set(
          `journey:${journey.id}:milestone:${event.milestone_id}`,
          entry,
        );
      }
    }
  }

  for (const { journey_id, achievements } of details) {
    const journey = journeys.get(journey_id);
    if (!journey) continue;
    for (const achievement of achievements) {
      if (!achievement.completed_at) continue;
      const key = `journey:${journey_id}:journey_achievement:${achievement.id}`;
      const entry =
        bySource.get(
          `journey:${journey_id}:progress_event:${achievement.completion_event_id}`,
        ) ?? add(journey, key, achievement.completed_at, achievement.title);
      entry.achievements += 1;
      bySource.set(key, entry);
    }
  }

  // The ledger is newest-first. A reversal cancels the prior award for the same entitlement.
  const seen = new Set<string>();
  for (const posting of postings) {
    const { entitlement_key: key } = posting;
    if (seen.has(key)) continue;
    seen.add(key);
    if (posting.amount <= 0) continue;

    const journeyId = /^journey:(\d+):/.exec(key)?.[1];
    const journey = journeyId ? journeys.get(Number(journeyId)) : undefined;
    if (!journey) continue;
    const label =
      posting.reason === "journey"
        ? "Journey completed"
        : posting.reason === "chapter"
          ? "Chapter reward"
          : "Achievement reward";
    const entry =
      bySource.get(key) ?? add(journey, key, posting.effective_at, label);
    entry.moments += posting.amount;
  }

  const byDay = new Map<string, ActivityEntry[]>();
  entries.sort(
    (a, b) =>
      b.occurredAt.getTime() - a.occurredAt.getTime() ||
      b.id.localeCompare(a.id, undefined, { numeric: true }),
  );
  for (const entry of entries) {
    const day = byDay.get(entry.day);
    if (day) day.push(entry);
    else byDay.set(entry.day, [entry]);
  }
  return byDay;
}

function progressTitle(
  event: ProgressEventResponse,
  unit: string | null,
  milestone?: string,
) {
  if (event.event_type === "milestone_completed") {
    return milestone ? `${milestone} completed` : "Milestone completed";
  }
  if (event.duration_seconds !== null) {
    const seconds = event.duration_seconds;
    const parts = [
      [Math.floor(seconds / 3600), "h"],
      [Math.floor((seconds % 3600) / 60), "m"],
      [seconds % 60, "s"],
    ];
    const duration = parts
      .filter(([amount]) => amount)
      .map(([amount, suffix]) => `${amount}${suffix}`)
      .join(" ");
    return `+${duration || "0s"}`;
  }
  if (event.value === null) return milestone ?? "Progress logged";
  const amount = event.value.toLocaleString(undefined, {
    signDisplay: "always",
    maximumSignificantDigits: 15,
  });
  const progress = unit ? `${amount} ${unit}` : amount;
  return milestone ? `${progress} · ${milestone}` : progress;
}
