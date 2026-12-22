import { eachDayOfInterval, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { formatValue } from "@/components/stride/journey-card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  formatLocalDate,
  useJourneyActivityYears,
  useJourneyCalendar,
  useProgressHistory,
} from "@/hooks/queries/use-stride";
import { cn } from "@/lib/utils";
import type {
  JourneyResponse,
  MilestoneResponse,
  ProgressEventResponse,
} from "@/types/stride";

const dayColors = [
  "border-border/70 bg-background",
  "border-(--journey-accent)/15 bg-(--journey-accent)/30",
  "border-(--journey-accent)/25 bg-(--journey-accent)/60",
  "border-(--journey-accent)/40 bg-(--journey-accent)",
];
const dayOffsets: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -7,
  ArrowRight: 7,
};
const previewLimit = 3;
const historyLimit = 500;

export function JourneyActivityCalendar({
  journey,
  milestones,
}: {
  journey: JourneyResponse;
  milestones: MilestoneResponse[] | undefined;
}) {
  const today = new Date();
  const currentYear = today.getFullYear();
  const [selectedYear, setYear] = useState<number>();
  const yearsQuery = useJourneyActivityYears(journey.id);
  const availableYears = yearsQuery.data ?? [];
  const year =
    selectedYear !== undefined && availableYears.includes(selectedYear)
      ? selectedYear
      : (availableYears[0] ?? currentYear);
  const calendar = useJourneyCalendar(journey.id, year);

  return (
    <section
      aria-label="Activity timeline"
      className="min-w-0 rounded-3xl border border-border/70 bg-card/80 p-4 shadow-sm md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/10">
            <CalendarDays
              aria-hidden="true"
              className="size-4 text-(--journey-accent)"
            />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight md:text-lg">
              Activity timeline
            </h2>
            <p className="text-xs text-muted-foreground">
              Follow your progress and milestones across the year.
            </p>
          </div>
        </div>

        <Select
          value={String(year)}
          onValueChange={(value) => setYear(Number(value))}
          disabled={!yearsQuery.data || availableYears.length === 0}
        >
          <SelectTrigger
            className="h-9 w-20 rounded-2xl border-border/70 bg-card/80 text-xs font-medium shadow-sm backdrop-blur-sm"
            aria-label="Activity year"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-[min(16rem,var(--radix-select-content-available-height))] w-20 min-w-0 rounded-2xl">
            {availableYears.map((availableYear) => (
              <SelectItem
                key={availableYear}
                value={String(availableYear)}
                className="w-auto rounded-xl py-1 text-[11px] data-[state=checked]:bg-accent/80 data-[state=checked]:font-medium"
              >
                {availableYear}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {yearsQuery.isError && !yearsQuery.data ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <p role="alert">Could not load activity years.</p>
          <Button
            size="sm"
            variant="outline"
            disabled={yearsQuery.isFetching}
            onClick={() => void yearsQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : yearsQuery.isPending ? (
        <Skeleton
          className="mt-4 h-36 w-full rounded-lg"
          role="status"
          aria-label="Loading activity years"
        />
      ) : calendar.data ? (
        <ActivityGrid
          key={year}
          year={year}
          today={formatLocalDate(today)}
          activity={calendar.data.activity}
          renderDay={(date, count, preview) => (
            <DayLogs
              journey={journey}
              date={date}
              count={count}
              milestones={milestones}
              preview={preview}
            />
          )}
        />
      ) : calendar.isError ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/60 px-3 py-2">
          <p role="alert" className="text-xs text-muted-foreground">
            Could not load the activity timeline.
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={calendar.isFetching}
            onClick={() => void calendar.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <Skeleton
          className="mt-4 h-36 w-full rounded-lg"
          role="status"
          aria-label="Loading activity timeline"
        />
      )}
    </section>
  );
}

export function ActivityGrid({
  year,
  today,
  activity,
  countType = "log",
  initialDate,
  renderDay,
}: {
  year: number;
  today: string;
  activity: { date: string; event_count: number }[];
  countType?: "log" | "activity";
  initialDate?: string | undefined;
  renderDay: (date: string, count: number, preview: boolean) => ReactNode;
}) {
  const plural = countType === "log" ? "logs" : "activities";
  const formatCount = (count: number) =>
    count === 0
      ? `No ${plural}`
      : `${count} ${count === 1 ? countType : plural}`;
  const detailId = useId();
  const { days, weeks } = useMemo(() => {
    const isoYear = String(year).padStart(4, "0");
    const start = parseISO(`${isoYear}-01-01`);
    const leadingDays = (start.getDay() + 6) % 7;
    const dates = eachDayOfInterval({
      start,
      end: parseISO(`${isoYear}-12-31`),
    });
    const dayFormat = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    const monthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });
    return {
      weeks: Math.ceil((dates.length + leadingDays) / 7),
      days: dates.map((day, index) => ({
        date: formatLocalDate(day),
        label: dayFormat.format(day),
        monthLabel: day.getDate() === 1 ? monthFormat.format(day) : null,
        column: Math.floor((index + leadingDays) / 7) + 1,
        row: ((index + leadingDays) % 7) + 1,
      })),
    };
  }, [year]);
  const logsByDay = new Map<string, number>();
  for (const { date, event_count } of activity) {
    logsByDay.set(date, (logsByDay.get(date) ?? 0) + event_count);
  }

  const gridScroller = useRef<HTMLDivElement>(null);
  const dayButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusedDay, setFocusedDay] = useState<number>();
  const [selectedIndex, setSelectedIndex] = useState<number>();
  const initialIndex = Math.max(
    0,
    days.findIndex(({ date }) => date === (initialDate ?? today)),
  );
  const tabbableDay = focusedDay ?? initialIndex;

  useEffect(() => {
    const scroller = gridScroller.current;
    const day = dayButtons.current[initialIndex];
    if (
      !initialDate ||
      !scroller ||
      !day ||
      scroller.scrollWidth <= scroller.clientWidth
    )
      return;
    const rightEdge = scroller.getBoundingClientRect().right;
    const dayEdge = day.getBoundingClientRect().right;
    scroller.scrollLeft += Math.max(0, dayEdge - rightEdge + 16);
  }, [initialDate, initialIndex]);
  const selectedDay =
    selectedIndex === undefined ? undefined : days[selectedIndex];
  const selectedCount = selectedDay
    ? (logsByDay.get(selectedDay.date) ?? 0)
    : 0;

  function handleDayKey(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const offset = dayOffsets[event.key];
    if (!offset) return;
    event.preventDefault();
    dayButtons.current[index + offset]?.focus();
  }

  return (
    <>
      <div
        ref={gridScroller}
        className="mt-4 overflow-x-auto rounded-2xl border border-border/65 bg-muted/30"
      >
        <div className="grid min-w-[41rem] grid-cols-[auto_minmax(0,1fr)] gap-x-2 px-3 py-3 sm:gap-x-3 sm:px-4">
          <div
            aria-hidden="true"
            className="col-start-2 row-start-1 mb-2 grid gap-1 text-[10px] font-medium text-muted-foreground"
            style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
          >
            {days.map(
              ({ date, monthLabel, column }) =>
                monthLabel && (
                  <span
                    key={date}
                    className="row-start-1 whitespace-nowrap"
                    style={{ gridColumn: column }}
                  >
                    {monthLabel}
                  </span>
                ),
            )}
          </div>

          <div
            aria-hidden="true"
            className="col-start-1 row-start-2 grid grid-rows-7 gap-1 text-right text-[10px] leading-none text-muted-foreground"
          >
            <span className="row-start-1 self-center">Mon</span>
            <span className="row-start-3 self-center">Wed</span>
            <span className="row-start-5 self-center">Fri</span>
          </div>

          <TooltipProvider delayDuration={180}>
            <div
              role="group"
              aria-label={`Daily activity for ${year}. Use arrow keys to move between days.`}
              className="col-start-2 row-start-2 grid grid-rows-7 gap-1"
              style={{
                gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`,
              }}
            >
              {days.map(({ date, label, column, row }, index) => {
                const count = logsByDay.get(date) ?? 0;
                const isSelected = index === selectedIndex;
                const countLabel = formatCount(count);
                const dayLabel = `${label}, ${countLabel}`;

                return (
                  <Tooltip key={date}>
                    <TooltipTrigger asChild>
                      <button
                        ref={(button) => {
                          dayButtons.current[index] = button;
                        }}
                        type="button"
                        tabIndex={index === tabbableDay ? 0 : -1}
                        aria-label={dayLabel}
                        aria-current={date === today ? "date" : undefined}
                        aria-expanded={isSelected}
                        aria-controls={isSelected ? detailId : undefined}
                        className={cn(
                          "aspect-square min-w-0 rounded-[3px] border transition-colors hover:border-foreground/70 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                          dayColors[Math.min(count, dayColors.length - 1)],
                          date === today && "border-(--journey-accent)",
                          isSelected &&
                            "ring-1 ring-foreground ring-offset-1 ring-offset-card",
                        )}
                        style={{
                          gridColumnStart: column,
                          gridRowStart: row,
                        }}
                        onFocus={() => setFocusedDay(index)}
                        onKeyDown={(event) => handleDayKey(event, index)}
                        onClick={() =>
                          setSelectedIndex(isSelected ? undefined : index)
                        }
                      />
                    </TooltipTrigger>
                    <TooltipContent
                      aria-label={dayLabel}
                      sideOffset={8}
                      collisionPadding={12}
                      className="w-max max-w-[min(17rem,calc(100vw-1.5rem))] rounded-3xl border border-border/70 bg-card/95 p-1.5 text-card-foreground shadow-lg backdrop-blur-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1.5">
                        <p className="text-xs font-semibold">{label}</p>
                        <span className="rounded-full bg-accent/60 px-2 py-0.5 text-[11px] text-muted-foreground">
                          {countLabel}
                        </span>
                      </div>
                      {count > 0 && renderDay(date, count, true)}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </TooltipProvider>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {logsByDay.size === 0
            ? `No ${plural} this year`
            : `${logsByDay.size} active ${logsByDay.size === 1 ? "day" : "days"}`}
        </span>
        <div
          aria-label={`Activity levels from no ${plural} to three or more`}
          role="img"
          className="flex items-center gap-1.5"
        >
          <span>Less</span>
          {dayColors.map((color) => (
            <span
              key={color}
              className={cn("size-2.5 rounded-[2px] border", color)}
            />
          ))}
          <span>More</span>
        </div>
      </div>

      {selectedDay && (
        <div
          id={detailId}
          role="region"
          aria-label={`${countType === "log" ? "Logs" : "Activities"} for ${selectedDay.label}`}
          className="mt-4 rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/5 px-4 py-3"
        >
          <h3 className="text-sm font-semibold">{selectedDay.label}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatCount(selectedCount)}
          </p>
          {selectedCount > 0 &&
            renderDay(selectedDay.date, selectedCount, false)}
        </div>
      )}
    </>
  );
}

function DayLogs({
  journey,
  date,
  count,
  milestones,
  preview = false,
}: {
  journey: JourneyResponse;
  date: string;
  count: number;
  milestones: MilestoneResponse[] | undefined;
  preview?: boolean;
}) {
  const history = useProgressHistory(journey.id, {
    startDate: date,
    endDate: date,
    limit: preview && count > previewLimit ? previewLimit : historyLimit,
  });

  if (history.isPending) {
    return (
      <p
        className={cn(
          "text-xs text-muted-foreground",
          preview ? "px-2 py-1" : "mt-2",
        )}
      >
        Loading logs…
      </p>
    );
  }
  if (history.isError) {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 text-xs",
          preview ? "px-2 py-1" : "mt-2",
        )}
      >
        <p role={preview ? undefined : "alert"}>Could not load logs.</p>
        {!preview && (
          <Button
            size="sm"
            variant="outline"
            disabled={history.isFetching}
            onClick={() => void history.refetch()}
          >
            Retry
          </Button>
        )}
      </div>
    );
  }
  if (history.data.length === 0) {
    return (
      <p
        className={cn(
          "text-xs text-muted-foreground",
          preview ? "px-2 py-1" : "mt-2",
        )}
      >
        No logs for this day.
      </p>
    );
  }

  return (
    <>
      <ul
        className={cn(
          "text-xs",
          preview
            ? "space-y-1"
            : "mt-2 divide-y divide-border/60 border-t border-border/60",
        )}
      >
        {history.data.map((event) => (
          <li
            key={event.id}
            className={
              preview
                ? "rounded-2xl border border-border/60 bg-card/60 px-2.5 py-2"
                : "py-1.5 last:pb-0"
            }
          >
            <p className="font-medium">
              <JourneyActivityLabel
                event={event}
                unit={journey.unit}
                milestones={milestones}
              />
            </p>
            {event.note && (
              <p
                className={cn(
                  "text-muted-foreground",
                  preview
                    ? "line-clamp-2 wrap-anywhere"
                    : "wrap-anywhere whitespace-pre-wrap",
                )}
              >
                {event.note}
              </p>
            )}
          </li>
        ))}
      </ul>
      {preview && count > previewLimit && (
        <p className="px-2 pt-1.5 pb-1 text-muted-foreground">
          Select the day to see more.
        </p>
      )}
      {!preview && count > historyLimit && (
        <p className="mt-2 text-xs text-muted-foreground">
          Showing the latest {historyLimit} logs.
        </p>
      )}
    </>
  );
}

export function JourneyActivityLabel({
  event,
  unit,
  milestones,
}: {
  event: ProgressEventResponse;
  unit: string | null;
  milestones: MilestoneResponse[] | undefined;
}) {
  const milestone = milestones?.find(({ id }) => id === event.milestone_id);
  if (event.event_type === "milestone_completed") {
    return milestone ? `${milestone.name} completed` : "Milestone completed";
  }
  if (milestone) return milestone.name;
  if (event.duration_seconds !== null) {
    const seconds = event.duration_seconds;
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return (
      [
        hours ? `${hours}h` : "",
        minutes ? `${minutes}m` : "",
        seconds % 60 ? `${seconds % 60}s` : "",
      ]
        .filter(Boolean)
        .join(" ") || "0s"
    );
  }
  return event.value === null
    ? "Progress update"
    : `+${formatValue(event.value)}${unit ? ` ${unit}` : ""}`;
}
