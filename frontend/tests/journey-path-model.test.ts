import { expect, test } from "bun:test";
import { buildJourneyPath } from "@/components/stride/journey-path-model";
import type {
  JourneyResponse,
  MilestoneResponse,
  ProgressEventResponse,
  ProgressSummaryResponse,
} from "@/types/stride";

const start = "2024-01-01T10:00:00Z";
const activeJourney: JourneyResponse = {
  id: 1,
  name: "Reading route",
  run_number: null,
  description: "",
  category: "learning_skills",
  tracking_method: "count",
  target_value: 4,
  unit: "books",
  status: "active",
  start_date: "2024-01-01",
  started_at: start,
  target_date: null,
  created_at: start,
  updated_at: start,
  is_active: true,
  is_paused: false,
  is_completed: false,
  is_archived: false,
  is_milestone_based: false,
  is_count_based: true,
  is_quantity_based: false,
  is_duration_based: false,
  accepts_progress: true,
  quick_add_values: [],
  chapter_mode: "individual",
  chapter_blueprint: null,
};

function countEvent(
  id: number,
  milestoneId: number | null,
  occurredAt: string,
): ProgressEventResponse {
  return {
    id,
    journey_id: activeJourney.id,
    milestone_id: milestoneId,
    event_type: "progress",
    value: 1,
    duration_seconds: null,
    occurred_at: occurredAt,
    note: null,
    created_at: occurredAt,
  };
}

test("named routes find the latest recorded chapter and the next two gaps independently", () => {
  const fourth = countEvent(1, 73, "2024-01-03T10:00:00Z");
  const second = countEvent(2, 47, "2024-01-04T10:00:00Z");
  const chapters: MilestoneResponse[] = [58, 47, 62, 73].map((id, index) => {
    const stamp = [fourth, second].find(
      (event) => event.milestone_id === id,
    )?.occurred_at;
    return {
      id,
      journey_id: activeJourney.id,
      name: `Book ${index + 1}`,
      description: "",
      position: index + 1,
      target_value: null,
      unit: null,
      status: stamp ? "completed" : "pending",
      created_at: start,
      completed_at: stamp ?? null,
      is_completed: Boolean(stamp),
      is_pending: !stamp,
    };
  });
  const progress: ProgressSummaryResponse = {
    journey: activeJourney,
    current_value: 2,
    target_value: 4,
    remaining: 2,
    percentage: 50,
    event_count: 2,
    milestones_completed: 2,
    milestones_total: 4,
  };

  const path = buildJourneyPath(activeJourney, progress, chapters, [
    fourth,
    second,
  ]);

  expect(path.steps.map((step) => step.key)).toEqual([
    "chapter-58",
    "chapter-47",
    "chapter-62",
    "chapter-73",
  ]);
  expect(path.previous?.event?.id).toBe(second.id);
  expect(path.previous?.milestoneId).toBe(47);
  expect(path.current?.milestoneId).toBe(58);
  expect(path.upcoming?.milestoneId).toBe(62);
});

test("large repeating routes keep the next rounds visible and group distant rounds", () => {
  const journey: JourneyResponse = {
    ...activeJourney,
    chapter_mode: "repeating",
    chapter_blueprint: "Read",
    target_value: 3650,
  };
  const progress: ProgressSummaryResponse = {
    journey,
    current_value: 1,
    target_value: 3650,
    remaining: 3649,
    percentage: 100 / 3650,
    event_count: 1,
    milestones_completed: 0,
    milestones_total: 0,
  };
  const event = countEvent(1, null, start);

  const path = buildJourneyPath(journey, progress, [], [event]);

  expect(path.previous?.event?.id).toBe(event.id);
  expect(path.current?.detail).toBe("Round 2");
  expect(path.upcoming?.detail).toBe("Round 3");
  expect(path.steps).toHaveLength(102);
  expect(path.steps.at(-2)?.detail).toBe("Round 101");
  expect(path.steps.at(-1)?.detail).toBe("Rounds 102–3650");
});
