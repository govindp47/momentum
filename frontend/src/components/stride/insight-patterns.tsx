import { useState } from "react";
import { format, parseISO } from "date-fns";
import {
  AlarmClock,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Layers3,
} from "lucide-react";
import { ActivityRewards } from "@/components/stride/stride-activity-trail";
import { goalAmount } from "@/components/stride/journey-amount";
import { Button } from "@/components/ui/button";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn } from "@/lib/utils";
import type { StrideInsightsResponse } from "@/types/stride";

const blocks = ["00–06", "06–12", "12–18", "18–24"];
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ActivityClock({ data }: { data: StrideInsightsResponse }) {
  const peak = Math.max(...data.rhythm.flat());
  const [slot, setSlot] = useState<number>();
  const index = slot ?? data.rhythm.flat().indexOf(peak);
  const count = data.rhythm.flat()[index];
  const weekday = Math.floor(index / 4);
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <section className="min-w-0 rounded-3xl border border-sky-500/25 bg-card/80 p-4 shadow-sm sm:p-5">
        <h2 className="flex items-center gap-2 font-bold tracking-tight">
          <AlarmClock className="size-5 text-sky-500" />
          When the hours light up
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Each square counts distinct days with a log in that six-hour stretch,
          in local time.
        </p>
        <table className="mt-3 w-full table-fixed border-separate border-spacing-1 text-center text-xs font-semibold tabular-nums">
          <caption className="sr-only">
            Activity by weekday and time of day
          </caption>
          <thead>
            <tr className="font-medium text-muted-foreground">
              <th scope="col" className="w-10 text-left">
                Day
              </th>
              {blocks.map((block) => (
                <th key={block} scope="col" className="text-[10px] sm:text-xs">
                  {block}
                </th>
              ))}
              <th scope="col" className="w-9 text-right">
                Days
              </th>
            </tr>
          </thead>
          <tbody>
            {data.rhythm.map((row, i) => (
              <tr key={weekdays[i]}>
                <th className="text-left" scope="row">
                  {weekdays[i]}
                </th>
                {row.map((amount, j) => {
                  const key = i * 4 + j;
                  return (
                    <td key={j}>
                      <button
                        type="button"
                        aria-label={`${weekdays[i]} ${blocks[j]} · ${amount} days`}
                        aria-pressed={key === index}
                        onClick={() => setSlot(key)}
                        className="h-8 w-full rounded-lg transition-colors hover:ring-1 hover:ring-sky-500 aria-pressed:ring-2 aria-pressed:ring-sky-600 dark:aria-pressed:ring-sky-300"
                        style={{
                          backgroundColor: `color-mix(in oklab,var(--color-sky-500) ${amount ? 10 + (45 * amount) / peak : 4}%,transparent)`,
                        }}
                      >
                        {amount || "·"}
                      </button>
                    </td>
                  );
                })}
                <td className="text-right">{data.weekdays[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p
          aria-live="polite"
          className="mt-2 rounded-xl bg-sky-500/8 p-3 text-xs leading-relaxed"
        >
          <b>
            {weekdays[weekday]} · {blocks[index % 4]}
          </b>{" "}
          — {count} of {data.weekdays[weekday]} active days for this weekday.
          {count === peak && " A peak time in this window."}
        </p>
      </section>
      <DayExplorer data={data} />
    </div>
  );
}

function DayExplorer({ data }: { data: StrideInsightsResponse }) {
  const [pinned, setPinned] = useState<string>();
  const dates = Object.keys(data.days).sort();
  const day =
    pinned && data.days[pinned] ? pinned : data.current.totals.best_day;
  const index = day ? dates.indexOf(day) : -1;
  const totals = day ? data.days[day] : undefined;
  if (!day || !totals) return null;
  const touched = data.journeys.filter((row) => row.daily[day] !== undefined);
  return (
    <section className="min-w-0 rounded-3xl border border-amber-500/30 bg-linear-to-bl from-amber-500/8 via-card to-card p-4 shadow-sm sm:p-5">
      <h2 className="flex items-center gap-2 font-bold tracking-tight">
        <CalendarHeart className="size-5 text-amber-500" />A day worth unfolding
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Start on the day with the most logs. Leaf through every date with
        progress or rewards.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <Button
          size="icon"
          variant="outline"
          className="rounded-full"
          aria-label="Earlier activity"
          disabled={index <= 0}
          onClick={() => setPinned(dates[index - 1])}
        >
          <ChevronLeft />
        </Button>
        <div className="text-center" aria-live="polite">
          <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
            {day === data.current.totals.best_day
              ? "Busiest day"
              : `Day ${index + 1} of ${dates.length}`}
          </div>
          <time dateTime={day} className="text-sm font-bold">
            {format(parseISO(day), "EEE, MMM d, yyyy")}
          </time>
        </div>
        <Button
          size="icon"
          variant="outline"
          className="rounded-full"
          aria-label="Later activity"
          disabled={index >= dates.length - 1}
          onClick={() => setPinned(dates[index + 1])}
        >
          <ChevronRight />
        </Button>
      </div>
      <div className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs font-semibold">
        <span>
          {totals.logs} logs · {totals.milestones} milestones
        </span>
        <ActivityRewards
          achievements={totals.achievements}
          moments={totals.moments}
          showEmpty
        />
      </div>
      <ul className="max-h-44 space-y-3 overflow-y-auto">
        {touched.map(({ journey, daily }) => {
          const category = journeyCategoryMetadata[journey.category];
          const Icon = category.icon;
          return (
            <li
              key={journey.id}
              className={cn(
                "flex flex-wrap items-center gap-2 text-xs",
                category.accentClass,
              )}
            >
              <Icon className="size-4 shrink-0 text-(--journey-accent)" />
              <span className="min-w-0 flex-1 basis-28 font-semibold wrap-anywhere">
                {journey.name}
              </span>
              <b className="wrap-anywhere">
                +{goalAmount(journey, daily[day] ?? 0)}
              </b>
            </li>
          );
        })}
      </ul>
      {!touched.length && (
        <p className="text-xs text-muted-foreground">
          A reward arrived on a day without logs.
        </p>
      )}
      {pinned && day !== data.current.totals.best_day && (
        <Button
          size="sm"
          variant="link"
          className="mt-3 px-0"
          onClick={() => setPinned(undefined)}
        >
          Back to the busiest day
        </Button>
      )}
    </section>
  );
}

export function JourneyDistribution({
  data,
  selectJourney,
}: {
  data: StrideInsightsResponse;
  selectJourney: (id: number) => void;
}) {
  const [byDays, setByDays] = useState(true);
  const rows = data.journeys.filter((row) => row.totals.logs);
  if (rows.length < 2) return null;
  const weight = ({ totals }: (typeof rows)[number]) =>
    byDays ? totals.active_days : totals.logs;
  const total = rows.reduce((sum, row) => sum + weight(row), 0);
  const ordered = rows.sort((a, b) => weight(b) - weight(a));
  return (
    <section className="min-w-0 rounded-3xl border border-violet-500/25 bg-card/80 p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold tracking-tight">
            <Layers3 className="size-5 text-violet-500" />
            Where the effort gathered
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {byDays
              ? "One mark per journey per day, regardless of how many times you logged."
              : "Each progress log has equal weight, regardless of its unit."}
          </p>
        </div>
        <div
          role="group"
          aria-label="Allocation measure"
          className="flex rounded-full border bg-muted/50 p-1"
        >
          {["Journey days", "Logs"].map((label, index) => (
            <button
              key={label}
              type="button"
              aria-pressed={byDays === (index === 0)}
              onClick={() => setByDays(index === 0)}
              className="rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div aria-hidden className="mt-5 flex h-9 overflow-hidden rounded-xl">
        {ordered.map((row) => (
          <div
            key={row.journey.id}
            className={cn(
              "h-full border-r border-card bg-(--journey-accent) last:border-none",
              journeyCategoryMetadata[row.journey.category].accentClass,
            )}
            style={{ width: `${(weight(row) / total) * 100}%` }}
          />
        ))}
      </div>
      <div className="mt-4 grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
        {ordered.map((row) => (
          <button
            key={row.journey.id}
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-xl p-2 text-left text-xs hover:bg-(--journey-accent)/10",
              journeyCategoryMetadata[row.journey.category].accentClass,
            )}
            onClick={() => selectJourney(row.journey.id)}
          >
            <span className="size-3 shrink-0 rounded bg-(--journey-accent)" />
            <span className="truncate font-semibold">{row.journey.name}</span>
            <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
              {weight(row)} · {Math.round((weight(row) / total) * 1000) / 10}%
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
