import type { JourneyResponse } from "@/types/stride";

export function goalAmount(journey: JourneyResponse, value: number) {
  if (journey.is_duration_based) {
    const seconds = Math.round(value * 3600);
    return (
      [
        Math.floor(seconds / 3600) && `${Math.floor(seconds / 3600)}h`,
        Math.floor((seconds % 3600) / 60) &&
          `${Math.floor((seconds % 3600) / 60)}m`,
        seconds % 60 && `${seconds % 60}s`,
      ]
        .filter(Boolean)
        .join(" ") || (value > 0 ? "<1s" : "0h")
    );
  }
  const unit = journey.is_milestone_based
    ? value === 1
      ? "milestone"
      : "milestones"
    : journey.unit;
  return [
    value > 0 && value < 0.01
      ? "<0.01"
      : value.toLocaleString("en-US", { maximumFractionDigits: 2 }),
    unit,
  ]
    .filter(Boolean)
    .join(" ");
}
