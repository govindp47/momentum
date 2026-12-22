import { createFileRoute } from "@tanstack/react-router";
import { addDays, subYears } from "date-fns";
import {
  CalendarDays,
  Footprints,
  History,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";
import { APPLICATION_IDENTITIES } from "@/components/application-identity";
import { ActivityGrid } from "@/components/stride/journey-activity-calendar";
import {
  buildActivity,
  type ActivityEntry,
} from "@/components/stride/stride-activity-model";
import {
  ActivityRewards,
  StrideActivityTrail,
} from "@/components/stride/stride-activity-trail";
import {
  StrideDateRangeControl,
  type DateRange,
} from "@/components/stride/stride-date-range-control";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useStrideMomentPostings } from "@/hooks/queries/use-moments";
import {
  formatLocalDate,
  useActivityAchievementDetails,
  useStrideActivityHistory,
} from "@/hooks/queries/use-stride";
import { cn } from "@/lib/utils";

const strideTheme = APPLICATION_IDENTITIES.stride.theme;

export const Route = createFileRoute("/stride/history")({
  head: () => ({
    meta: [
      { title: "Activity — Stride" },
      {
        name: "description",
        content:
          "See progress, milestones, and rewards across your Stride journeys.",
      },
    ],
  }),
  component: StrideActivityPage,
});

function StrideActivityPage() {
  const [range, setRange] = useState<DateRange>({ kind: "30" });
  const today = new Date();
  const end = formatLocalDate(today);
  const bounds =
    range.kind === "custom"
      ? range
      : {
          start: formatLocalDate(
            range.kind === "year"
              ? addDays(subYears(today, 1), 1)
              : addDays(today, 1 - Number(range.kind)),
          ),
          end,
        };
  const history = useStrideActivityHistory();
  const moments = useStrideMomentPostings();
  const details = useActivityAchievementDetails(
    history.data?.journeys.map(({ journey }) => journey.id) ?? [],
  );
  const pending = history.isPending || details.pending || moments.isPending;
  const rewardErrors = [
    ...details.errors,
    ...(!moments.data && moments.isError ? [moments] : []),
  ];
  const data = useMemo(
    () =>
      history.data && !pending
        ? buildActivity(history.data, details.data, moments.data ?? [])
        : undefined,
    [history.data, details.data, moments.data, pending],
  );
  const days =
    data &&
    Array.from(data).filter(
      ([day]) => day >= bounds.start && day <= bounds.end,
    );
  const totals = days?.reduce(
    (total, [, activities]) => {
      total.count += activities.length;
      for (const activity of activities) {
        total.achievements += activity.achievements;
        total.moments += activity.moments;
      }
      return total;
    },
    { count: 0, achievements: 0, moments: 0 },
  );
  const historyFailed = !history.data && history.isError;

  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full min-w-0 max-w-5xl animate-fade-up space-y-7 pb-12 md:space-y-8">
        <StridePageIntro
          icon={History}
          eyebrow="LOOKING BACK"
          title="See the path you’ve taken."
          description="Every recorded step becomes part of the story."
        />

        {historyFailed ? (
          <ActivityRetry
            message="Could not load Stride activity."
            disabled={history.isFetching}
            onRetry={() => void history.refetch()}
          />
        ) : rewardErrors.length > 0 && !pending ? (
          <ActivityRetry
            message="Some achievements and Moments are unavailable."
            disabled={rewardErrors.every((query) => query.isFetching)}
            onRetry={() => {
              for (const query of rewardErrors) {
                if (!query.isFetching) void query.refetch();
              }
            }}
          />
        ) : null}

        <YearInMotion
          days={data}
          today={end}
          loading={!historyFailed && pending}
        />

        <section
          aria-labelledby="trail-log"
          className="relative isolate min-w-0 overflow-hidden rounded-3xl border border-violet-500/25 bg-card/80 p-3 shadow-sm sm:p-5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(155deg,color-mix(in_oklab,var(--color-violet-500)_9%,transparent),transparent_38%),radial-gradient(circle,color-mix(in_oklab,var(--color-violet-500)_42%,transparent)_0.8px,transparent_1.3px)] bg-size-[100%_100%,18px_18px] opacity-40 mask-[linear-gradient(black,transparent_12rem)] dark:opacity-25"
          />
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
            <ActivityHeading
              id="trail-log"
              icon={Footprints}
              description="Steps, scribbles, and the rewards picked up along the way."
            >
              Trail log
            </ActivityHeading>
            <div className="ml-auto flex max-w-full flex-wrap items-center justify-between gap-x-2.5 gap-y-2 max-sm:w-full sm:justify-end">
              {totals && (
                <div
                  aria-live="polite"
                  className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5"
                >
                  <span className="text-xs font-semibold whitespace-nowrap text-muted-foreground tabular-nums">
                    {totals.count.toLocaleString()}{" "}
                    {totals.count === 1 ? "activity" : "activities"}
                  </span>
                  <ActivityRewards
                    achievements={
                      details.errors.length ? null : totals.achievements
                    }
                    moments={rewardErrors.length ? null : totals.moments}
                    showEmpty
                  />
                </div>
              )}
              <StrideDateRangeControl
                id="activity-date-window"
                label="Activity dates"
                range={range}
                setRange={setRange}
                bounds={bounds}
                today={end}
                className="h-9 w-auto min-w-0 max-w-full border-violet-500/25"
              />
            </div>
          </div>

          {days && totals ? (
            <div className="mt-4 border-t border-violet-500/20 pt-3">
              {totals.count > 0 ? (
                <StrideActivityTrail
                  key={`${bounds.start}/${bounds.end}`}
                  days={days}
                  count={totals.count}
                />
              ) : (
                <p className="px-1 text-xs text-muted-foreground">
                  No activities in this window.
                </p>
              )}
            </div>
          ) : !historyFailed && pending ? (
            <div
              role="status"
              aria-label="Loading trail log"
              className="mt-4 space-y-2 border-t border-border/60 pt-4"
            >
              <Skeleton className="h-3 w-24 rounded-full" />
              <Skeleton className="h-15 rounded-2xl" />
              <Skeleton className="h-15 rounded-2xl" />
            </div>
          ) : null}
        </section>
      </div>
    </AppShell>
  );
}

function YearInMotion({
  days,
  today,
  loading,
}: {
  days: Map<string, ActivityEntry[]> | undefined;
  today: string;
  loading: boolean;
}) {
  const [selectedYear, setYear] = useState<number>();
  const years = Array.from(
    new Set(Array.from(days?.keys() ?? [], (date) => Number(date.slice(0, 4)))),
  );
  const year =
    selectedYear !== undefined && years.includes(selectedYear)
      ? selectedYear
      : (years[0] ?? Number(today.slice(0, 4)));
  const selectedDays = Array.from(days ?? []).filter(
    ([date]) => Number(date.slice(0, 4)) === year,
  );

  return (
    <section
      aria-labelledby="activity-year-heading"
      className={cn(
        "relative isolate min-w-0 overflow-hidden rounded-3xl border bg-card/80 p-3 shadow-sm sm:p-5 [--journey-accent:var(--color-violet-500)] dark:[--journey-accent:var(--color-violet-400)]",
        strideTheme.border,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 -z-10 bg-linear-to-bl opacity-65 mask-[radial-gradient(ellipse_at_top_right,black,transparent_75%)]",
          strideTheme.gradient,
        )}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2.5">
        <ActivityHeading
          id="activity-year-heading"
          icon={CalendarDays}
          description="A year of footprints, with every journey on the same map."
        >
          Year in motion
        </ActivityHeading>
        <Select
          value={String(year)}
          onValueChange={(value) => setYear(Number(value))}
          disabled={years.length === 0}
        >
          <SelectTrigger
            aria-label="Activity year"
            className={cn(
              "h-9 w-20 rounded-2xl bg-card/80 text-xs font-medium shadow-sm",
              strideTheme.border,
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-[min(16rem,var(--radix-select-content-available-height))] w-20 min-w-0 rounded-2xl">
            {(years.length > 0 ? years : [year]).map((value) => (
              <SelectItem
                key={value}
                value={String(value)}
                className="w-auto rounded-xl py-1 text-[11px] data-[state=checked]:bg-accent/80"
              >
                {value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {days ? (
        <ActivityGrid
          key={year}
          year={year}
          today={today}
          countType="activity"
          initialDate={selectedDays[0]?.[0]}
          activity={selectedDays.map(([date, activities]) => ({
            date,
            event_count: activities.length,
          }))}
          renderDay={(date, count, preview) => (
            <ul
              className={cn(
                "divide-y divide-border/60",
                preview ? "px-2" : "mt-2 border-t border-border/60",
              )}
            >
              {days
                .get(date)
                ?.slice(0, preview ? 3 : count)
                .map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline gap-x-2 py-1.5 text-xs"
                  >
                    <span className="font-semibold wrap-anywhere">
                      {entry.title}
                    </span>
                    <span className="text-muted-foreground wrap-anywhere">
                      {entry.journey.name}
                    </span>
                  </li>
                ))}
              {preview && count > 3 && (
                <li className="py-1.5 text-xs text-muted-foreground">
                  +{count - 3} more
                </li>
              )}
            </ul>
          )}
        />
      ) : loading ? (
        <Skeleton
          role="status"
          aria-label="Loading yearly activity"
          className="mt-4 h-36 rounded-2xl sm:h-40"
        />
      ) : null}
    </section>
  );
}

function ActivityHeading({
  id,
  icon: Icon,
  description,
  children,
}: {
  id: string;
  icon: LucideIcon;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-2xl border",
          strideTheme.border,
          strideTheme.surface,
          strideTheme.foreground,
        )}
      >
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-base font-bold tracking-tight sm:text-lg">
          {children}
        </h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
    </div>
  );
}

function ActivityRetry({
  message,
  disabled,
  onRetry,
}: {
  message: string;
  disabled: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card/80 px-3 py-2">
      <p role="alert" className="text-xs text-muted-foreground">
        {message}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="h-8 rounded-xl text-xs"
        disabled={disabled}
        onClick={onRetry}
      >
        Retry
      </Button>
    </div>
  );
}
