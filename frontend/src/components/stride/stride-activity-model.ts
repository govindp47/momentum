import type { ProgressEventResponse, TrailEntryResponse } from "@/types/stride";

export interface ActivityEntry {
  id: string;
  journey: TrailEntryResponse["journey"];
  title: string;
  note?: string | null;
  achievements: number;
  moments: number;
}

export function groupActivity(rows: TrailEntryResponse[]) {
  const byDay = new Map<string, ActivityEntry[]>();
  for (const row of rows) {
    const entry: ActivityEntry = {
      id: row.id,
      journey: row.journey,
      title: row.event
        ? progressTitle(row.event, row.journey.unit, row.milestone_name)
        : (row.title ?? "Progress logged"),
      note: row.event?.note ?? null,
      achievements: row.achievements,
      moments: row.moments,
    };
    const day = byDay.get(row.day);
    if (day) day.push(entry);
    else byDay.set(row.day, [entry]);
  }
  return byDay;
}

function progressTitle(
  event: ProgressEventResponse,
  unit: string | null,
  milestone: string | null,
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
