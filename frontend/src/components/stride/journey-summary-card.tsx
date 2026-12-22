import { Link } from "@tanstack/react-router";
import {
  AlarmClock,
  CalendarDays,
  Flame,
  Hourglass,
  RefreshCw,
  Repeat2,
  Sparkles,
  Trophy,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatValue } from "@/components/stride/journey-card";
import { resolveJourneyIcon } from "@/components/stride/icons";
import { AchievementMiniCard } from "@/components/ui/achievement-card";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/ui/app-icon";
import { MomentsAmount } from "@/components/ui/moments-amount";
import {
  useAchievementDetails,
  useAchievements,
  useJourneyStats,
} from "@/hooks/queries/use-stride";
import { useJourneyMomentsEarned } from "@/hooks/queries/use-moments";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn, formatPercentage } from "@/lib/utils";
import type { JourneyResponse } from "@/types/stride";

/** A compact quest summary, used only by the all-journeys list. */
export function JourneySummaryCard({ journey }: { journey: JourneyResponse }) {
  const stats = useJourneyStats(journey.id);
  const rewards = useAchievementDetails(journey.id);
  const moments = useJourneyMomentsEarned(journey.id);
  const category = journeyCategoryMetadata[journey.category];
  const Icon = resolveJourneyIcon(journey.category, journey.tracking_method);
  const progress = stats.data?.progress;
  const percentage = progress?.percentage;
  const planned = journey.status === "planned";
  const daysRemaining = stats.data?.pace.days_remaining;
  const daysElapsed = stats.data
    ? Math.max(0, stats.data.pace.days_elapsed - 1)
    : undefined;
  const timeLeft =
    daysRemaining != null && daysElapsed !== undefined
      ? daysRemaining / Math.max(1, daysElapsed + daysRemaining)
      : null;
  const urgency =
    planned || journey.is_completed || journey.is_archived || timeLeft === null
      ? "normal"
      : timeLeft <= 0.2
        ? "urgent"
        : timeLeft <= 0.5
          ? "soon"
          : "normal";
  const timingLabel = planned
    ? "Waiting to start"
    : journey.target_date
      ? daysRemaining == null
        ? "Target timing unavailable"
        : daysRemaining < 0
          ? `${Math.abs(daysRemaining)} days past target`
          : `${daysRemaining} days left${urgency === "urgent" ? " · 20% or less of the target window remains" : ""}`
      : daysElapsed === undefined
        ? "Elapsed time unavailable"
        : `${daysElapsed} days in motion`;
  const TimingIcon = !journey.target_date
    ? CalendarDays
    : urgency === "urgent"
      ? AlarmClock
      : Hourglass;
  const boost = rewards.data?.boost.boost_bps;
  const failed = stats.isError || rewards.isError || moments.isError;
  const retrying = stats.isFetching || rewards.isFetching || moments.isFetching;

  return (
    <article
      aria-label={journey.name}
      className={cn(
        "group relative isolate flex h-full min-w-0 flex-col rounded-2xl border border-(--journey-accent)/30 bg-card p-3.5 shadow-sm transition-[border-color,box-shadow] hover:border-(--journey-accent)/60 hover:shadow-md has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
        category.accentClass,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_22%,transparent),transparent_65%),linear-gradient(125deg,color-mix(in_oklab,var(--journey-accent)_7%,transparent),transparent_55%)]" />
        <div className="absolute top-0 right-0 h-32 w-2/3 bg-[linear-gradient(to_right,var(--journey-accent)_1px,transparent_1px),linear-gradient(to_bottom,var(--journey-accent)_1px,transparent_1px)] bg-size-[22px_22px] opacity-15 mask-[radial-gradient(ellipse_at_top_right,black,transparent_75%)]" />
        <Icon
          className="absolute top-7 -right-2 size-24 rotate-12 text-(--journey-accent) opacity-[0.09]"
          strokeWidth={1}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
        <span
          title={category.label}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-2xl border border-(--journey-accent)/25 bg-card/75 px-1.5 py-1"
        >
          <Icon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-(--journey-accent)"
          />
          <span className="truncate">{category.label}</span>
        </span>
        <div className="flex shrink-0 items-center gap-2">
          {journey.run_number != null && (
            <span
              aria-label={`Run ${journey.run_number}`}
              title={`Run ${journey.run_number}`}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-muted-foreground tabular-nums"
            >
              <Repeat2
                aria-hidden="true"
                className="size-4 text-violet-600 dark:text-violet-400"
              />
              {journey.run_number}
            </span>
          )}
          <span
            aria-label={timingLabel}
            title={timingLabel}
            className={cn(
              "inline-flex shrink-0 items-center gap-1 text-xs font-bold tabular-nums",
              urgency === "urgent"
                ? "text-status-no"
                : urgency === "soon"
                  ? "text-amber-800 dark:text-amber-300"
                  : "text-muted-foreground",
            )}
          >
            <TimingIcon aria-hidden="true" className="size-4" />
            <SummaryValue loading={!planned && !stats.data && !stats.isError}>
              {planned
                ? "On deck"
                : journey.target_date
                  ? daysRemaining == null
                    ? "—"
                    : `${daysRemaining < 0 ? "−" : ""}${Math.abs(daysRemaining)}d`
                  : daysElapsed === undefined
                    ? "—"
                    : `${daysElapsed}d`}
            </SummaryValue>
          </span>
        </div>
      </div>

      <div className="mt-2 flex-1">
        <h2 className="text-base leading-5 font-bold tracking-tight wrap-anywhere">
          <Link
            to="/stride/journeys/$journeyId"
            params={{ journeyId: String(journey.id) }}
            aria-label={
              journey.run_number == null
                ? undefined
                : `${journey.name}, Run ${journey.run_number}`
            }
            className="line-clamp-2 outline-none after:absolute after:inset-0 after:z-10 after:rounded-2xl"
          >
            {journey.name}
          </Link>
        </h2>
        {journey.description && (
          <p
            title={journey.description}
            className="mt-1 line-clamp-1 text-[11px] leading-4 wrap-anywhere text-muted-foreground"
          >
            {journey.description}
          </p>
        )}
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <p
            className="min-w-0 truncate text-[11px] text-muted-foreground tabular-nums"
            title={
              progress
                ? `${formatValue(progress.current_value)} / ${formatValue(progress.target_value)}${journey.unit ? ` ${journey.unit}` : ""}`
                : undefined
            }
          >
            <SummaryValue loading={!progress && !stats.isError}>
              {progress ? (
                <>
                  <span className="font-semibold text-foreground">
                    {formatValue(progress.current_value)}
                  </span>
                  {" / "}
                  {formatValue(progress.target_value)}
                  {journey.unit ? ` ${journey.unit}` : ""}
                </>
              ) : (
                "—"
              )}
            </SummaryValue>
          </p>
          <div className="flex shrink-0 items-center gap-2.5">
            <span
              title="Current streak"
              aria-label={
                stats.data
                  ? `${stats.data.streak.current_streak}-day streak`
                  : "Streak unavailable"
              }
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground tabular-nums"
            >
              <Flame
                aria-hidden="true"
                className={cn(
                  "size-4",
                  stats.data && stats.data.streak.current_streak > 0
                    ? "fill-orange-500/15 text-orange-600 dark:text-orange-400"
                    : "text-muted-foreground",
                )}
              />
              <SummaryValue loading={!stats.data && !stats.isError}>
                {stats.data ? stats.data.streak.current_streak : "—"}
              </SummaryValue>
            </span>
            <span className="text-lg leading-5 font-bold tracking-tight tabular-nums">
              <SummaryValue loading={!progress && !stats.isError}>
                {percentage !== undefined
                  ? formatPercentage(percentage, 0)
                  : "—"}
              </SummaryValue>
            </span>
          </div>
        </div>
        <div
          role="progressbar"
          aria-label={`${journey.name} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={
            percentage !== undefined
              ? Math.min(100, Math.max(0, percentage))
              : undefined
          }
          aria-valuetext={
            percentage !== undefined
              ? formatPercentage(percentage)
              : stats.isError
                ? "Unavailable"
                : "Loading"
          }
          className="relative mt-2 h-1.5 rounded-full bg-(--journey-accent)/10 ring-1 ring-(--journey-accent)/20"
        >
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-(--journey-accent)"
            style={{ width: `${Math.min(100, Math.max(0, percentage ?? 0))}%` }}
          />
          {[25, 50, 75].map((position) => (
            <span
              key={position}
              aria-hidden="true"
              className={cn(
                "absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-card",
                percentage !== undefined && percentage >= position
                  ? "bg-(--journey-accent)"
                  : "bg-card ring-1 ring-(--journey-accent)/30",
              )}
              style={{ left: `${position}%` }}
            />
          ))}
        </div>
      </div>

      {/* Card actions sit above the stretched link. */}
      <dl className="pointer-events-none relative isolate z-20 mt-3 grid grid-cols-[0.85fr_1fr_1.15fr] items-center gap-2 px-2.5 py-1.5 [--reward-cut:polygon(0_0,calc(100%_-_0.4rem)_0,100%_0.4rem,100%_100%,0.4rem_100%,0_calc(100%_-_0.4rem))] before:absolute before:inset-0 before:-z-20 before:bg-(--journey-accent)/25 before:[clip-path:var(--reward-cut)] after:absolute after:inset-px after:-z-10 after:bg-[linear-gradient(110deg,var(--card),color-mix(in_oklab,var(--journey-accent)_8%,var(--card)))] after:[clip-path:var(--reward-cut)]">
        <RewardStat
          label="Current boost"
          icon={
            <Sparkles
              aria-hidden="true"
              className="size-4 text-amber-600 dark:text-amber-400"
            />
          }
        >
          <SummaryValue loading={!rewards.data && !rewards.isError}>
            {boost !== undefined ? (
              <span
                className={cn(
                  boost > 10_000 && "text-amber-800 dark:text-amber-300",
                )}
              >
                {(boost / 10_000).toLocaleString(undefined, {
                  maximumFractionDigits: 4,
                })}
                ×
              </span>
            ) : (
              "—"
            )}
          </SummaryValue>
        </RewardStat>
        <RewardStat
          label="Moments earned"
          icon={<AppIcon name="moments" className="size-4" />}
        >
          <SummaryValue
            loading={moments.data === undefined && !moments.isError}
          >
            {moments.data !== undefined ? (
              <MomentsAmount amount={moments.data} showIcon={false} />
            ) : (
              "—"
            )}
          </SummaryValue>
        </RewardStat>
        <RewardStat
          label="Achievements earned"
          icon={
            <span
              inert
              className="pointer-events-none relative block h-[25.2px] w-[17.55px] shrink-0"
            >
              <AchievementMiniCard
                title="Achievements"
                stone="emberwake"
                icon={Trophy}
                tabIndex={-1}
                className="absolute top-0 left-0 origin-top-left scale-[0.45] [&>div]:translate-y-0! [&>div]:shadow-sm! [&>div]:transition-none!"
              />
            </span>
          }
        >
          <SummaryValue loading={!rewards.data && !rewards.isError}>
            {rewards.data ? (
              rewards.data.achievements.length > 0 ? (
                <>
                  {
                    rewards.data.achievements.filter(
                      (achievement) => achievement.completed_at,
                    ).length
                  }
                  <span className="text-[10px] font-medium text-muted-foreground">
                    /{rewards.data.achievements.length}
                  </span>
                </>
              ) : (
                <LegacyAchievementCount journeyId={journey.id} />
              )
            ) : (
              "—"
            )}
          </SummaryValue>
        </RewardStat>
      </dl>

      {failed && (
        <Button
          variant="ghost"
          size="sm"
          className="relative z-20 mt-1 h-6 gap-1 self-end rounded-lg px-1.5 text-[10px]"
          disabled={retrying}
          aria-label={`Retry unavailable details for ${journey.name}`}
          onClick={() => {
            if (stats.isError) void stats.refetch();
            if (rewards.isError) void rewards.refetch();
            if (moments.isError) void moments.refetch();
          }}
        >
          <RefreshCw
            aria-hidden="true"
            className={cn("size-3", retrying && "motion-safe:animate-spin")}
          />
          Retry
        </Button>
      )}
    </article>
  );
}

function RewardStat({
  label,
  icon,
  children,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      title={label}
      className="flex min-w-0 items-center gap-1.5 border-l border-(--journey-accent)/15 pl-2 first:border-0 first:pl-0"
    >
      <dt className="shrink-0">
        <span aria-hidden="true">{icon}</span>
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 text-xs font-bold tracking-tight wrap-anywhere tabular-nums">
        {children}
      </dd>
    </div>
  );
}

function SummaryValue({
  loading,
  children,
}: {
  loading: boolean;
  children: ReactNode;
}) {
  return loading ? (
    <span
      role="status"
      aria-label="Loading"
      className="inline-block h-[1em] w-6 rounded-sm bg-primary/10 align-middle motion-safe:animate-pulse"
    />
  ) : (
    children
  );
}

function LegacyAchievementCount({ journeyId }: { journeyId: number }) {
  const achievements = useAchievements(journeyId, true);
  return (
    <SummaryValue loading={!achievements.data && !achievements.isError}>
      {achievements.data
        ? achievements.data.filter(
            (achievement) => achievement.is_unlocked && achievement.unlocked_at,
          ).length
        : "—"}
      {achievements.data && (
        <span className="text-[10px] font-medium text-muted-foreground">
          /{achievements.data.length}
        </span>
      )}
      {achievements.isError && (
        <button
          type="button"
          className="pointer-events-auto relative z-20 ml-1 text-[10px] font-medium underline"
          disabled={achievements.isFetching}
          onClick={() => void achievements.refetch()}
          aria-label="Retry achievement count"
        >
          Retry
        </button>
      )}
    </SummaryValue>
  );
}
