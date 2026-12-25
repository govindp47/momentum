import { AwardInReach } from "@/components/stride/journey-pace";
import { useRef, useState } from "react";
import { addDays, format, parseISO } from "date-fns";

import { PaceReadout, NextMove } from "@/components/stride/journey-pace";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Flame,
  Plus,
  Route as RouteIcon,
  Footprints,
  Check,
  ChevronRight,
  Crosshair,
  Flag,
} from "lucide-react";
import { goalAmount } from "@/components/stride/journey-amount";
import { resolveJourneyIcon } from "@/components/stride/icons";
import { ProgressDialog } from "@/components/stride/progress-dialog";
import { groupActivity } from "@/components/stride/stride-activity-model";
import {
  ActivityRewards,
  StrideActivityTrail,
} from "@/components/stride/stride-activity-trail";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatLocalDate,
  useDailyFocus,
  useStrideDay,
  useStrideActivityHistory,
} from "@/hooks/queries/use-stride";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn, formatPercentage } from "@/lib/utils";
import type { DailyFocusResponse, JourneyResponse } from "@/types/stride";

import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";

export const Route = createFileRoute("/stride/today")({
  head: () => ({
    meta: [
      { title: "Today — Stride" },
      {
        name: "description",
        content:
          "See your active journeys, recent momentum, milestones, and daily progress in Stride.",
      },
    ],
  }),
  component: StrideTodayPage,
});

function StrideTodayPage() {
  const now = useStrideDay();
  const dayName = now.toLocaleDateString(undefined, { weekday: "long" });
  const dateName = now.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
  });

  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-7 pb-12 md:space-y-8">
        {/* ── Page introduction ───────────────────────────────────────── */}
        <StridePageIntro
          icon={Footprints}
          eyebrow={`${dayName.toUpperCase()} · ${dateName.toUpperCase()}`}
          title="Keep moving forward."
          description="Your journeys are moving. Keep the rhythm going today."
        />
        <DailyTrail key={formatLocalDate(now)} day={formatLocalDate(now)} />
      </div>
    </AppShell>
  );
}

function DailyTrail({ day }: { day: string }) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const journeys = useDailyFocus(day, timezone);
  const history = useStrideActivityHistory(day, day, timezone);
  // A log can reorder the board, clear the current filter or finish the last
  // active goal. Keep the submitted journey stable until the dialog closes.
  const [selection, setSelection] = useState<JourneyResponse>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const first = history.data?.pages[0];
  const days = Array.from(
    groupActivity(history.data?.pages.flatMap((page) => page.entries) ?? []),
  );
  return (
    <div
      ref={board}
      tabIndex={-1}
      className="space-y-7 outline-none md:space-y-8"
    >
      {journeys.isError ? (
        <Button
          variant="outline"
          disabled={journeys.isFetching}
          onClick={() => void journeys.refetch()}
        >
          Couldn’t load journeys · Retry
        </Button>
      ) : journeys.isPending ? (
        <Skeleton aria-label="Loading journeys" className="h-40 rounded-2xl" />
      ) : journeys.data.length ? (
        <FocusBoard
          items={journeys.data}
          day={day}
          onLog={(journey, button) => {
            trigger.current = button;
            setSelection(journey);
          }}
        />
      ) : (
        <div className="rounded-2xl border border-dashed border-violet-500/35 bg-violet-500/5 p-6 text-center">
          <p className="mb-3 text-sm font-semibold">
            A blank page for your next adventure.
          </p>
          <Button asChild className="rounded-full">
            <Link to="/stride/journeys/new">
              <Plus />
              Create a journey
            </Link>
          </Button>
        </div>
      )}
      <section
        className="rounded-3xl border border-violet-500/25 bg-card/80 p-4 shadow-sm sm:p-5"
        aria-labelledby="day-log"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            className="flex items-center gap-2 text-lg font-bold tracking-tight"
            id="day-log"
          >
            <Footprints className="size-5 text-violet-500" />
            Today’s footprints
          </h2>
          {first && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-muted-foreground">
              {first.count} {first.count === 1 ? "entry" : "entries"}
              <ActivityRewards
                achievements={first.achievements}
                moments={first.moments}
                showEmpty
              />
            </div>
          )}
        </div>
        {history.isPending ? (
          <Skeleton
            className="mt-4 h-20"
            aria-label="Loading today’s activity"
          />
        ) : (
          first &&
          (first.count ? (
            <StrideActivityTrail
              days={days}
              count={first.count}
              hasMore={history.hasNextPage}
              loadingMore={history.isFetchingNextPage}
              onLoadMore={() => void history.fetchNextPage()}
            />
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              The ink’s still dry. Your first step today will land here.
            </p>
          ))
        )}
        {history.isError && (
          <Button
            className="mt-3"
            variant="outline"
            disabled={history.isFetching}
            onClick={() =>
              void (history.isFetchNextPageError
                ? history.fetchNextPage()
                : history.refetch())
            }
          >
            Couldn’t load activity · Retry
          </Button>
        )}
      </section>
      {selection && (
        <ProgressDialog
          journey={selection}
          open
          onOpenChange={(open) => {
            if (!open) setSelection(undefined);
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const control = trigger.current;
            if (control?.isConnected) control.focus();
            else board.current?.focus();
          }}
        />
      )}
    </div>
  );
}

type LogAction = (journey: JourneyResponse, trigger: HTMLButtonElement) => void;

function FocusBoard({
  onLog,
  items,
  day,
}: {
  onLog: LogAction;
  items: DailyFocusResponse[];
  day: string;
}) {
  const [filter, setFilter] = useState<"all" | "open" | "logged">("all");
  const logged = items.filter((row) => row.today_logs > 0);
  const remaining = items.length - logged.length;
  const dates = Array.from({ length: 14 }, (_, i) =>
    addDays(parseISO(day), i - 13),
  );
  const rhythm = dates.map((date, i) => ({
    date,
    active: items.filter((row) => row.recent_days[i]).length,
  }));
  const shown = items.filter(
    (item) =>
      filter === "all" ||
      (filter === "logged" ? item.today_logs > 0 : item.today_logs === 0),
  );
  const leading = items[0];
  const share = logged.length / items.length;
  return (
    <div className="space-y-6">
      <section className="relative isolate grid min-w-0 gap-5 overflow-hidden rounded-3xl border border-violet-500/25 bg-card p-5 shadow-sm sm:p-6 md:grid-cols-[1fr_1fr] md:items-center md:gap-7">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,color-mix(in_oklab,var(--color-violet-500)_17%,transparent),transparent_65%)]"
        />
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <div
            className="relative grid size-24 shrink-0 place-items-center rounded-full bg-violet-500/15 p-2"
            style={{
              backgroundImage: `conic-gradient(var(--color-emerald-500) ${share * 100}%, transparent 0)`,
            }}
          >
            <span className="grid size-full place-content-center rounded-full bg-card text-center text-2xl font-extrabold tabular-nums">
              {logged.length}/{items.length}
              <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                Logged
              </span>
            </span>
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="text-lg font-bold tracking-tight">
              {remaining === 0
                ? "Every trail has a footprint"
                : logged.length
                  ? "The first strokes of today"
                  : "Where the day begins"}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {remaining === 0
                ? "You’ve moved every active journey today."
                : `${remaining} active ${remaining === 1 ? "journey still has" : "journeys still have"} room for a first step today.`}
            </p>
            {leading && remaining > 0 && filter !== "logged" && (
              <a
                href={`#daily-${leading.progress.journey.id}`}
                className="mt-2 inline-flex max-w-full items-center gap-1 text-xs font-bold text-violet-700 hover:underline dark:text-violet-300"
              >
                <Crosshair className="size-4 shrink-0" />{" "}
                <span className="truncate">
                  Up first · {leading.progress.journey.name}
                </span>{" "}
                <ChevronRight className="size-3 shrink-0" />
              </a>
            )}
          </div>
        </div>
        <div className="min-w-0 border-t border-violet-500/20 pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h3 className="font-bold">A fortnight in motion</h3>
            <span className="text-muted-foreground">
              {rhythm.filter((d) => d.active).length} of 14 days active
            </span>
          </div>
          <div
            className="mt-3 flex justify-between gap-1"
            aria-label="Active journeys per day"
          >
            {rhythm.map(({ date, active }) => (
              <span
                key={formatLocalDate(date)}
                className="flex min-w-0 flex-1 flex-col items-center gap-1 text-[10px] font-semibold tabular-nums"
                title={format(date, "MMM d") + ": " + active + " journeys"}
              >
                <span className="sr-only">{format(date, "MMMM d")} · </span>
                {active}
                <span className="flex h-12 w-full max-w-5 items-end rounded-full bg-violet-500/10">
                  <span
                    className={cn(
                      "w-full rounded-full bg-violet-500",
                      formatLocalDate(date) === day && "bg-emerald-500",
                    )}
                    style={{ height: `${(100 * active) / items.length}%` }}
                  />
                </span>
                <span className="text-muted-foreground">
                  {format(date, "d")}
                </span>
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Journeys with a log each day, among those active now.
          </p>
        </div>
      </section>
      <section className="space-y-4" aria-labelledby="active-board">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="active-board"
              className="flex items-center gap-2 text-lg font-bold tracking-tight"
            >
              <RouteIcon className="size-5 text-violet-500" />A step within
              reach
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Due dates lead the way, followed by streaks and pace.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div
              role="group"
              aria-label="Journey check-ins"
              className="flex rounded-full border bg-muted/50 p-1"
            >
              {(["all", "open", "logged"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  aria-pressed={filter === key}
                  className="rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
                >
                  {{ all: "All", open: "Still open", logged: "Logged" }[key]} ·{" "}
                  {
                    {
                      all: items.length,
                      open: remaining,
                      logged: logged.length,
                    }[key]
                  }
                </button>
              ))}
            </div>
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/stride/journeys">
                Journeys <ArrowUpRight />
              </Link>
            </Button>
          </div>
        </div>
        {shown.length ? (
          <div
            className={cn("grid gap-4", shown.length > 1 && "md:grid-cols-2")}
          >
            {shown.map((item) => (
              <DailyJourney
                onLog={onLog}
                key={item.progress.journey.id}
                item={item}
                today={day}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed p-5 text-center text-sm text-muted-foreground">
            {filter === "open"
              ? "Every path has a mark today."
              : "Your first check-in will light up this space."}{" "}
            <Button size="sm" variant="link" onClick={() => setFilter("all")}>
              See all
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

function DailyJourney({
  onLog,
  item,
  today,
}: {
  onLog: LogAction;
  item: DailyFocusResponse;
  today: string;
}) {
  const { progress, streak, pace } = item;
  const journey = progress.journey;

  const category = journeyCategoryMetadata[journey.category];
  const Icon = resolveJourneyIcon(journey.category, journey.tracking_method);
  const params = { journeyId: String(journey.id) };
  const canLog = journey.accepts_progress && !journey.is_milestone_based;
  return (
    <article
      tabIndex={-1}
      id={`daily-${journey.id}`}
      className={cn(
        "relative isolate flex min-w-0 scroll-mt-20 flex-col gap-3.5 rounded-3xl border border-(--journey-accent)/30 bg-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5",
        category.accentClass,
      )}
    >
      <div
        aria-hidden
        className="absolute inset-0 -z-10 overflow-hidden rounded-3xl bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_14%,transparent),transparent_65%)]"
      >
        <Icon className="absolute -top-4 right-1 size-28 rotate-12 text-(--journey-accent) opacity-10" />
      </div>
      <div className="flex items-center gap-3">
        <span className="rounded-xl border border-(--journey-accent)/25 bg-(--journey-accent)/10 p-2.5">
          <Icon className="size-5 text-(--journey-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-muted-foreground">
            {category.label}
            {journey.run_number != null && ` · Run ${journey.run_number}`}
          </p>
          <h3 className="font-bold tracking-tight wrap-anywhere">
            <Link
              className="hover:underline"
              to="/stride/journeys/$journeyId"
              params={params}
            >
              {journey.name}
            </Link>
          </h3>
        </div>
        {item.today_logs > 0 && (
          <Check
            aria-label="Logged today"
            className="size-6 shrink-0 rounded-full bg-emerald-500/15 p-1 text-emerald-600 dark:text-emerald-400"
          />
        )}
      </div>
      <div className="space-y-2">
        <div className="flex justify-between gap-2 text-xs font-semibold tabular-nums">
          <span className="wrap-anywhere">
            {journey.is_duration_based
              ? goalAmount(journey, progress.current_value)
              : progress.current_value.toLocaleString("en-US", {
                  maximumFractionDigits: 3,
                })}{" "}
            / {goalAmount(journey, progress.target_value)}
          </span>
          {formatPercentage(progress.percentage)}
        </div>
        <Progress
          aria-label={journey.name}
          value={Math.min(100, Math.max(0, progress.percentage))}
          className="h-2 bg-(--journey-accent)/10 [&>div]:bg-(--journey-accent)"
        />
      </div>
      <NextMove item={item} today={today} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-muted-foreground">
        <span className="flex items-center gap-1">
          <Flame className="size-4 text-orange-500" />
          {streak.current_streak}d streak · best {streak.longest_streak}d
        </span>
        {progress.milestones_total > 0 && (
          <span className="flex items-center gap-1">
            <Flag className="size-3.5 text-violet-500" />
            {progress.milestones_completed}/{progress.milestones_total} chapters
          </span>
        )}
        {pace.days_remaining != null && journey.target_date && (
          <span className="ml-auto">
            {journey.target_date < today
              ? "Past target"
              : journey.target_date === today
                ? "Due today"
                : `${pace.days_remaining}d left`}
          </span>
        )}
      </div>
      <div>
        <div className="mb-1 flex justify-between text-[11px] font-medium text-muted-foreground">
          <span>Last 14 days</span>
          <span>{item.recent_days.filter(Boolean).length} active</span>
        </div>
        <div className="flex gap-1">
          {item.recent_days.map((count, index) => {
            const label = `${format(addDays(parseISO(today), index - 13), "MMM d")} · ${count} logs`;
            return (
              <span
                key={index}
                title={label}
                className={cn(
                  "h-2 min-w-0 flex-1 rounded-full bg-muted",
                  count === 1
                    ? "bg-(--journey-accent)/60"
                    : count > 1 && "bg-(--journey-accent)",
                )}
              >
                <span className="sr-only">{label}</span>
              </span>
            );
          })}
        </div>
      </div>
      <AwardInReach item={item} />
      <details className="text-xs">
        <summary className="cursor-pointer font-semibold hover:underline">
          What would it take to finish?
        </summary>
        <div className="mt-2 space-y-2">
          <p>{goalAmount(journey, progress.remaining)} to go</p>
          <PaceReadout item={item} />
        </div>
      </details>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-(--journey-accent)/20 pt-3">
        <span className="text-xs font-semibold text-muted-foreground">
          {item.today_logs
            ? `${item.today_logs} ${item.today_logs === 1 ? "log" : "logs"} today`
            : `${streak.active_days} active days so far`}
        </span>
        {canLog ? (
          <Button
            className="ml-auto rounded-full bg-[color-mix(in_oklab,var(--journey-accent)_35%,var(--foreground))] text-background"
            aria-label={`Log progress for ${journey.name}`}
            onClick={(event) => onLog(journey, event.currentTarget)}
          >
            <Plus />
            Log progress
          </Button>
        ) : (
          <Button asChild className="ml-auto rounded-full" variant="outline">
            <Link to="/stride/journeys/$journeyId" params={params}>
              View journey <ArrowUpRight />
            </Link>
          </Button>
        )}
      </div>
    </article>
  );
}
