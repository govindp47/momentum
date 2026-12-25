import { PeriodRace } from "@/components/stride/insight-trend";
import { useState } from "react";
import {
  addDays,
  differenceInCalendarDays,
  format,
  parseISO,
  subYears,
} from "date-fns";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Compass,
  Flame,
  Footprints,
  Gauge,
  Flag,
  Sparkles,
  Waves,
} from "lucide-react";
import { ActivityRewards } from "@/components/stride/stride-activity-trail";
import {
  StrideDateRangeControl,
  type DateRange,
} from "@/components/stride/stride-date-range-control";
import { goalAmount } from "@/components/stride/journey-amount";
import { PaceReadout } from "@/components/stride/journey-pace";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useDailyFocus,
  useJourneys,
  useStrideInsights,
  formatLocalDate,
  useStrideDay,
} from "@/hooks/queries/use-stride";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn, formatPercentage } from "@/lib/utils";
import type {
  ActivityPeriod,
  JourneySlice,
  StrideInsightsResponse,
} from "@/types/stride";
import {
  ActivityClock,
  JourneyDistribution,
} from "@/components/stride/insight-patterns";
import { ChartNoAxesCombined } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";

export const Route = createFileRoute("/stride/insights")({
  head: () => ({
    meta: [
      { title: "Insights — Stride" },
      {
        name: "description",
        content:
          "Understand your consistency, pace, and progress trends in Stride.",
      },
    ],
  }),
  component: StrideInsightsPage,
});

function StrideInsightsPage() {
  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-7 pb-12 md:space-y-8">
        <StridePageIntro
          icon={ChartNoAxesCombined}
          eyebrow="PATTERNS, NOT PRESSURE"
          title="See how you’re moving."
          description="Progress becomes clearer when you step back and look at the pattern."
        />
        <JourneyPatterns />
      </div>
    </AppShell>
  );
}

const panel =
  "min-w-0 rounded-3xl border border-violet-500/25 bg-card/80 p-4 shadow-sm sm:p-5";
const heading = "flex items-center gap-2 text-base font-bold tracking-tight";

function JourneyPatterns() {
  const today = formatLocalDate(useStrideDay());
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [scope, setScope] = useState("all");
  const [range, setRange] = useState<DateRange>({ kind: "30" });
  const [pickedYear, setYear] = useState<number>();
  const year = pickedYear ?? Number(today.slice(0, 4));
  const journeys = useJourneys();
  const bounds =
    range.kind === "custom"
      ? { start: range.start, end: range.end }
      : {
          start: formatLocalDate(
            addDays(
              range.kind === "year"
                ? subYears(parseISO(today), 1)
                : addDays(parseISO(today), -Number(range.kind)),
              1,
            ),
          ),
          end: today,
        };
  const report = useStrideInsights({
    start_date: bounds.start,
    end_date: bounds.end,
    year,
    timezone,
    reference_date: today,
    active_only: scope === "active",
    ...(scope.startsWith("journey-")
      ? { journey_id: Number(scope.slice(8)) }
      : {}),
  });
  const data = report.data;
  const setWindow = (period: ActivityPeriod) =>
    setRange({ kind: "custom", start: period.start, end: period.end });
  const pickJourney = (id: number) => {
    setScope(`journey-${id}`);
    const filters = document.getElementById("pattern-filters");
    filters?.focus({ preventScroll: true });
    filters?.scrollIntoView({ block: "start" });
  };
  const clear = () => {
    setRange({ kind: "30" });
    setScope("all");
    setYear(undefined);
  };
  return (
    <>
      <section
        id="pattern-filters"
        tabIndex={-1}
        aria-label="Choose journeys and dates"
        className="flex scroll-mt-20 flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/80 p-3 shadow-sm"
      >
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger
              aria-label="Journeys to include"
              className="w-60 max-w-full rounded-full [&>span]:truncate"
            >
              <Compass className="size-4 shrink-0 text-violet-500" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All journeys</SelectItem>
              <SelectItem value="active">Active journeys</SelectItem>
              {journeys.data?.map((journey) => (
                <SelectItem key={journey.id} value={`journey-${journey.id}`}>
                  {journey.name}
                  {journey.run_number != null && ` · Run ${journey.run_number}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <StrideDateRangeControl
            id="stride-insights-range"
            label="Insights dates"
            range={range}
            bounds={bounds}
            setRange={setRange}
            today={today}
            className="max-w-full rounded-full"
          />
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            onClick={clear}
          >
            Reset
          </Button>
        </div>
        <Link
          to="/stride/history"
          className="flex items-center gap-1 px-2 text-xs font-semibold hover:underline"
        >
          Walk the full trail <ArrowUpRight className="size-4" />
        </Link>
        {journeys.isError && (
          <Button
            variant="outline"
            disabled={journeys.isFetching}
            onClick={() => void journeys.refetch()}
          >
            Retry journey list
          </Button>
        )}
      </section>
      {report.isPending ? (
        <div aria-label="Loading journey patterns" className="space-y-5">
          <Skeleton className="h-44 rounded-3xl" />
          <Skeleton className="h-72 rounded-3xl" />
        </div>
      ) : report.isError ? (
        <div role="alert" className={panel}>
          The trail went quiet while loading these dates.{" "}
          <Button
            variant="outline"
            disabled={report.isFetching}
            onClick={() => void report.refetch()}
          >
            Retry insights
          </Button>
        </div>
      ) : (
        data && (
          <>
            <Comparison data={data} />
            {(data.current.totals.logs ||
              data.previous.totals.logs ||
              data.current.totals.moments ||
              data.previous.totals.moments) > 0 && (
              <PeriodRace key={scope + bounds.start + bounds.end} data={data} />
            )}
            <YearChart
              data={data}
              year={year}
              setYear={setYear}
              today={today}
              selectPeriod={setWindow}
            />
            {data.current.totals.logs > 0 ? (
              <>
                <ActivityClock
                  key={scope + bounds.start + bounds.end}
                  data={data}
                />
                <JourneyDistribution data={data} selectJourney={pickJourney} />
              </>
            ) : (
              <div className={cn(panel, "text-center")}>
                <h2 className="font-bold">A quiet stretch of trail</h2>
                <p className="my-2 text-sm text-muted-foreground">
                  No progress logs in this selection. Try another month or widen
                  the view.
                </p>
                <Button variant="outline" onClick={clear}>
                  Reset filters
                </Button>
                <Button asChild variant="link">
                  <Link to="/stride/today">
                    Visit Today <ArrowUpRight />
                  </Link>
                </Button>
              </div>
            )}
            {data.journeys.length > 0 && (
              <JourneyLedger
                items={data.journeys}
                days={data.current.totals.active_days}
                onSelect={pickJourney}
              />
            )}
          </>
        )
      )}
      <PaceWatch today={today} timezone={timezone} scope={scope} />
    </>
  );
}

function periodLabel({ start, end }: ActivityPeriod) {
  return `${format(parseISO(start), "MMM d, yy")} – ${format(parseISO(end), "MMM d, yy")}`;
}

function Comparison({ data }: { data: StrideInsightsResponse }) {
  const { current, previous } = data;
  const scores = current.totals;
  const length =
    differenceInCalendarDays(parseISO(current.end), parseISO(current.start)) +
    1;
  const stats = [
    {
      name: "Active days",
      field: "active_days",
      icon: CalendarDays,
      color: "text-violet-500",
    },
    {
      name: "Progress logs",
      field: "logs",
      icon: Footprints,
      color: "text-sky-500",
    },
    {
      name: "Journeys moved",
      field: "journeys",
      icon: Compass,
      color: "text-emerald-500",
    },
    {
      name: "Longest run",
      field: "longest_run",
      icon: Flame,
      color: "text-orange-500",
    },
  ] as const;
  return (
    <section
      aria-labelledby="window"
      className={cn(
        panel,
        "relative isolate overflow-hidden bg-linear-to-br from-violet-500/10 via-card to-card",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="window" className={heading}>
            <Sparkles className="size-5 text-violet-500" />
            What the days added up to
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {periodLabel(current)} · Compared with {periodLabel(previous)}
          </p>
        </div>
        <span className="text-xs font-bold text-muted-foreground">
          {formatPercentage((scores.active_days / length) * 100, 1)} of days
          with progress
        </span>
      </div>
      <dl className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(({ name, field, icon: Icon, color }) => {
          const change = scores[field] - previous.totals[field];
          return (
            <div
              key={field}
              className="min-w-0 rounded-2xl border border-border/60 bg-card/75 p-3 shadow-sm"
            >
              <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Icon className={cn("size-4 shrink-0", color)} />
                {name}
              </dt>
              <dd className="mt-2 flex flex-wrap items-baseline gap-2 text-2xl font-bold tracking-tight tabular-nums">
                {scores[field].toLocaleString()}
                <span
                  className={cn(
                    "text-xs font-semibold tracking-normal text-muted-foreground",
                    change > 0 && "text-emerald-700 dark:text-emerald-300",
                  )}
                >
                  {change === 0 ? "Even" : change > 0 ? `+${change}` : change}
                </span>
              </dd>
              <dd className="mt-0.5 text-[11px] text-muted-foreground">
                Previous · {previous.totals[field]}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Flag className="size-4 text-violet-500" />
          <b>{scores.milestones}</b> milestones
          <ActivityRewards
            achievements={scores.achievements}
            moments={scores.moments}
            showEmpty
          />
        </div>
        <Link
          to="/stride/achievements"
          className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
        >
          Open the collection <ArrowUpRight className="size-4" />
        </Link>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        A run counts consecutive calendar days with progress across this
        selection. Rewards can arrive separately.
      </p>
    </section>
  );
}

const metrics = {
  active_days: "Active days",
  logs: "Logs",
  moments: "Moments",
} as const;
type Metric = keyof typeof metrics;
function YearChart({
  data,
  year,
  setYear,
  today,
  selectPeriod,
}: {
  data: StrideInsightsResponse;
  year: number;
  setYear: (year: number) => void;
  today: string;
  selectPeriod: (period: ActivityPeriod) => void;
}) {
  const [metric, setMetric] = useState<Metric>("active_days");
  const [hover, setHover] = useState<number>();
  const { months, current } = data;
  const peak = Math.max(1, ...months.map((p) => p.totals[metric]));
  const pinned = months.find(
    (m) => m.start === current.start && m.end === current.end,
  );
  const pick = hover === undefined ? undefined : months[hover];
  const detail = pick ?? pinned ?? months.at(-1);
  const start = months[0]?.start;
  const end = months.at(-1)?.end;
  return (
    <section className={panel} aria-labelledby="tide">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="tide" className={heading}>
            <Waves className="size-5 text-violet-500" />
            The tide of your year
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Pick a bar to explore that month across the page.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select
            value={String(year)}
            onValueChange={(value) => {
              setYear(Number(value));
              setHover(undefined);
            }}
          >
            <SelectTrigger
              aria-label="Chart year"
              className="w-24 rounded-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.years
                .filter((y) => y <= Number(today.slice(0, 4)))
                .map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            aria-pressed={start === current.start && end === current.end}
            className="rounded-full"
            disabled={!start || !end}
            onClick={() => {
              if (start && end)
                selectPeriod({ start, end, totals: current.totals });
            }}
          >
            Full year
          </Button>
        </div>
      </div>
      <div
        className="mt-4 flex flex-wrap gap-1"
        role="group"
        aria-label="Chart measure"
      >
        {(Object.keys(metrics) as Metric[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={metric === key}
            onClick={() => setMetric(key)}
            className="rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground aria-pressed:bg-violet-500/12 aria-pressed:text-violet-700 dark:aria-pressed:text-violet-300"
          >
            {metrics[key]}
          </button>
        ))}
      </div>
      <div
        className="mt-4 grid grid-cols-6 gap-1 sm:grid-cols-12 sm:gap-2"
        onMouseLeave={() => setHover(undefined)}
      >
        {Array.from({ length: 12 }, (_, index) => {
          const item = months[index];
          const label = format(new Date(year, index, 1), "MMM");
          const value = item?.totals[metric] ?? 0;
          return (
            <button
              key={label}
              type="button"
              disabled={!item}
              aria-label={`${label} · ${value} ${metrics[metric].toLowerCase()}`}
              aria-pressed={!!item && item === pinned}
              onMouseEnter={() => setHover(index)}
              onFocus={() => setHover(index)}
              onBlur={() => setHover(undefined)}
              onClick={() => {
                if (item) selectPeriod(item);
              }}
              className="group flex min-w-0 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-bold tabular-nums transition-colors hover:bg-violet-500/10 disabled:opacity-40 aria-pressed:bg-violet-500/10"
            >
              <span className="max-w-full truncate">{item ? value : "—"}</span>
              <span className="flex h-20 w-3/5 max-w-10 items-end rounded-lg bg-violet-500/7 sm:h-36">
                {value > 0 && (
                  <span
                    style={{ height: `${(100 * value) / peak}%` }}
                    className="min-h-1 w-full rounded-lg bg-linear-to-t from-violet-600 to-violet-400 transition-[height] group-aria-pressed:from-emerald-600 group-aria-pressed:to-emerald-400 motion-reduce:transition-none"
                  />
                )}
              </span>
              <span className="text-muted-foreground">{label}</span>
            </button>
          );
        })}
      </div>
      {detail && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-500/20 bg-violet-500/5 p-3 text-xs">
          <b>{format(parseISO(detail.start), "MMMM yyyy")}</b>
          <span>
            {detail.totals.active_days} active days · {detail.totals.logs} logs
            · {detail.totals.journeys} journeys
          </span>
          <ActivityRewards
            achievements={detail.totals.achievements}
            moments={detail.totals.moments}
            showEmpty
          />
        </div>
      )}
    </section>
  );
}

function JourneyLedger({
  items,
  days,
  onSelect,
}: {
  items: JourneySlice[];
  days: number;
  onSelect: (id: number) => void;
}) {
  return (
    <section className={panel} aria-labelledby="ledger">
      <h2 id="ledger" className={heading}>
        <Compass className="size-5 text-violet-500" />
        The distance behind each name
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Bars show each journey’s share of active days. Open a row for its
        strongest day and gains versus the preceding window.
      </p>
      <ul className="mt-3 divide-y">
        {items.map((row) => {
          const { journey, totals } = row;
          const category = journeyCategoryMetadata[journey.category];
          const Icon = category.icon;
          return (
            <li key={journey.id} className={category.accentClass}>
              <details className="group py-3" open={items.length === 1}>
                <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl hover:bg-(--journey-accent)/5 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                  <span className="shrink-0 rounded-xl bg-(--journey-accent)/10 p-2">
                    <Icon className="size-5 text-(--journey-accent)" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                      <span className="font-bold wrap-anywhere">
                        {journey.name}
                        {journey.run_number != null &&
                          ` · Run ${journey.run_number}`}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        {totals.active_days} active days · {totals.logs} logs
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-(--journey-accent)/10">
                      <div
                        className="h-full rounded-full bg-(--journey-accent)"
                        style={{
                          width: `${days ? (100 * totals.active_days) / days : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
                </summary>
                <div className="mt-4 space-y-4 rounded-2xl bg-(--journey-accent)/5 p-3 text-xs sm:ml-12">
                  <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">Progress logged</dt>
                      <dd className="mt-1 font-bold wrap-anywhere">
                        {goalAmount(journey, row.value)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Previous period</dt>
                      <dd className="mt-1 font-bold wrap-anywhere">
                        {goalAmount(journey, row.previous_value)} ·{" "}
                        {row.previous_days}d
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {row.best_date
                          ? `Peak · ${format(parseISO(row.best_date), "MMM d")}`
                          : "Peak day"}
                      </dt>
                      <dd className="mt-1 font-bold wrap-anywhere">
                        {row.best_date
                          ? goalAmount(journey, row.best_value)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Longest run</dt>
                      <dd className="mt-1 font-bold">
                        {totals.longest_run} days
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap items-center gap-3">
                    <ActivityRewards
                      achievements={totals.achievements}
                      moments={totals.moments}
                      showEmpty
                    />
                    {items.length > 1 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        onClick={() => onSelect(journey.id)}
                      >
                        Isolate journey
                      </Button>
                    )}
                    <Link
                      className="inline-flex items-center gap-1 font-semibold hover:underline"
                      to="/stride/journeys/$journeyId"
                      params={{ journeyId: String(journey.id) }}
                    >
                      Open journey <ArrowUpRight className="size-4" />
                    </Link>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PaceWatch({
  today,
  timezone,
  scope,
}: {
  today: string;
  timezone: string;
  scope: string;
}) {
  const query = useDailyFocus(today, timezone);
  const active = query.data?.filter(
    ({ progress }) =>
      !scope.startsWith("journey-") ||
      scope === `journey-${progress.journey.id}`,
  );
  if (active?.length === 0) return null;
  return (
    <section className={panel}>
      <h2 className={heading}>
        <Gauge className="size-5 text-emerald-500" />
        The road from here
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Live projections for active journeys, based on progress since starting.
        Paused days are accounted for.
      </p>
      {query.isPending ? (
        <Skeleton className="mt-4 h-24" />
      ) : query.isError ? (
        <Button
          variant="outline"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          Retry pace
        </Button>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {active?.map((item) => {
            const { journey } = item.progress;
            const category = journeyCategoryMetadata[journey.category];
            return (
              <div
                key={journey.id}
                className={cn(
                  "space-y-3 rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/5 p-4",
                  category.accentClass,
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                  <Link
                    to="/stride/journeys/$journeyId"
                    params={{ journeyId: String(journey.id) }}
                    className="wrap-anywhere hover:underline"
                  >
                    {journey.name}
                  </Link>
                  <span
                    className={cn(
                      "text-xs",
                      item.pace.is_on_pace === false
                        ? "text-orange-700 dark:text-orange-300"
                        : "text-muted-foreground",
                    )}
                  >
                    {item.pace.is_on_pace == null
                      ? "Open horizon"
                      : item.pace.is_on_pace
                        ? "On pace"
                        : "Below target pace"}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-(--journey-accent)/10">
                  <div
                    className="h-full rounded-full bg-(--journey-accent)"
                    style={{
                      width: `${Math.min(item.progress.percentage, 100)}%`,
                    }}
                  />
                </div>
                <div className="flex flex-wrap gap-x-3 text-xs">
                  <b>{formatPercentage(item.progress.percentage)} complete</b>
                  {goalAmount(journey, item.progress.remaining)} left ·{" "}
                  {item.streak.current_streak}d streak
                </div>
                <PaceReadout item={item} />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
