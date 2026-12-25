import { Link } from "@tanstack/react-router";
import { FacetedStone } from "@/components/ui/faceted-stone";
import { Trophy } from "lucide-react";
import { goalAmount } from "./journey-amount";
import { format, parseISO } from "date-fns";
import { CalendarClock, Gauge, Signpost } from "lucide-react";
import { formatValue } from "@/components/stride/journey-card";
import { cn } from "@/lib/utils";
import type { DailyFocusResponse } from "@/types/stride";

export function PaceReadout({ item }: { item: DailyFocusResponse }) {
  const { pace, progress } = item;
  const { journey } = progress;
  const estimate = pace.projected_completion_date;
  return (
    <div className="grid gap-1.5 text-xs leading-relaxed text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-1.5">
        <Gauge className="size-4 shrink-0 text-sky-500" />
        <span>
          Average{" "}
          <b className="text-foreground">
            {goalAmount(journey, pace.actual_daily_rate)}/day
          </b>
        </span>
        {pace.required_daily_rate != null && (
          <span>
            · Needed{" "}
            <b className="text-foreground">
              {goalAmount(journey, pace.required_daily_rate)}/day
            </b>
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5">
        <CalendarClock className="size-4 shrink-0 text-violet-500" />
        {estimate
          ? `Projected ${format(parseISO(estimate), "MMM d, yyyy")}`
          : "Projection awaits progress"}
        {journey.target_date && (
          <span>
            · Target {format(parseISO(journey.target_date), "MMM d, yyyy")}
          </span>
        )}
      </div>
    </div>
  );
}

export function NextMove({
  item,
  today,
}: {
  item: DailyFocusResponse;
  today: string;
}) {
  const { progress, priority, streak, next_milestone } = item;
  const { journey } = progress;
  const prompts = {
    due:
      journey.target_date === today
        ? "The target lands today"
        : "The target date has passed",
    streak: `Carry yesterday’s spark into day ${streak.current_streak + 1}`,
    pace: "The finish line needs a quicker rhythm",
    start: "Put the first mark on the map",
    resume: streak.last_active_date
      ? `Last step · ${format(parseISO(streak.last_active_date), "MMM d")}`
      : "Room for a fresh start",
    logged: journey.is_count_based
      ? `Today · ${item.today_logs} ${item.today_logs === 1 ? "chapter" : "chapters"} logged`
      : `Today · +${goalAmount(journey, item.today_value)}`,
  };
  const next =
    next_milestone ||
    (journey.is_count_based && progress.remaining > 0
      ? `${journey.chapter_blueprint || "Chapter"} · #${formatValue(progress.current_value + 1)}`
      : null);
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl bg-(--journey-accent)/8 p-3 text-xs",
        priority === "logged" && "bg-emerald-500/10",
      )}
    >
      <Signpost className="mt-0.5 size-4 shrink-0 text-(--journey-accent)" />
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <p className="font-bold">{prompts[priority]}</p>
        <p className="text-muted-foreground">
          {next
            ? `Up next · ${next}`
            : `${goalAmount(journey, progress.remaining)} to the finish`}
        </p>
      </div>
    </div>
  );
}

export function AwardInReach({ item }: { item: DailyFocusResponse }) {
  const award = item.closest_award;
  if (!award) return null;
  const journey = item.progress.journey;
  return (
    <Link
      to="/stride/journeys/$journeyId"
      params={{ journeyId: String(journey.id) }}
      className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-amber-500/20 bg-amber-500/5 px-3 py-2.5 text-xs hover:border-amber-500/50"
    >
      <FacetedStone
        stone={award.stone}
        icon={Trophy}
        size="compact"
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <span className="block text-[10px] font-bold tracking-wide text-amber-800 uppercase dark:text-amber-300">
          Closest achievement
        </span>
        <span className="font-bold wrap-anywhere">{award.title}</span>
      </div>
      <span className="shrink-0 text-xs font-bold tabular-nums">
        {formatValue(award.value)} / {formatValue(award.target)}
      </span>
    </Link>
  );
}
