import { useState } from "react";
import { format, parseISO } from "date-fns";
import { GitCompareArrows } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import type {
  ActivityPeriod,
  StrideInsightsResponse,
  TrendPoint,
} from "@/types/stride";

const metrics = {
  active_days: "Active days",
  logs: "Logs",
  moments: "Moments",
} as const;
type Metric = keyof typeof metrics;

function label(day: string) {
  return format(parseISO(day), "MMM d, yyyy");
}

function Reading({
  point,
  period,
  metric,
  earlier = false,
}: {
  point: TrendPoint;
  period: ActivityPeriod;
  metric: Metric;
  earlier?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-semibold">
        <span
          className={
            earlier
              ? "w-5 border-t-2 border-dashed border-sky-500"
              : "w-5 border-t-2 border-violet-500"
          }
        />
        {earlier ? "Previous" : "Selected"}
      </dt>
      <dd className="mt-1 font-bold tabular-nums">
        {point[metric].toLocaleString()}{" "}
        <span className="text-xs font-medium text-muted-foreground">
          {metrics[metric].toLowerCase()}
        </span>
      </dd>
      <dd className="text-[11px] leading-relaxed text-muted-foreground">
        {label(period.start)} – {label(point.day)}
      </dd>
    </div>
  );
}

export function PeriodRace({ data }: { data: StrideInsightsResponse }) {
  const [metric, setMetric] = useState<Metric>("active_days");
  const [pinned, setPinned] = useState<number>();
  const [hover, setHover] = useState<number>();
  const series = data.trend.map((point, i) => ({
    day: point.day,
    selected: point[metric],
    earlier: data.previous_trend[i]?.[metric],
  }));
  const last = series.length - 1;
  const index = Math.min(hover ?? pinned ?? last, last);
  const point = data.trend[index];
  const previous = data.previous_trend[index];
  if (last < 1 || !point || !previous) return null;
  const delta = point[metric] - previous[metric];
  return (
    <section
      aria-labelledby="two-windows"
      className="min-w-0 rounded-3xl border border-violet-500/25 bg-linear-to-bl from-violet-500/8 via-card to-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="two-windows"
            className="flex items-center gap-2 font-bold tracking-tight"
          >
            <GitCompareArrows className="size-5 text-violet-500" />
            Where the paths diverged
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Running totals from two equal stretches. Select a point or use the
            slider to compare the same distance into each.
          </p>
        </div>
        <div
          role="group"
          aria-label="Comparison measure"
          className="flex flex-wrap rounded-full border bg-muted/60 p-1"
        >
          {(Object.keys(metrics) as Metric[]).map((key) => (
            <button
              type="button"
              aria-pressed={metric === key}
              key={key}
              className="rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
              onClick={() => setMetric(key)}
            >
              {metrics[key]}
            </button>
          ))}
        </div>
      </div>
      <ChartContainer
        className="mt-5 h-48 w-full sm:h-56"
        config={{
          selected: {
            label: "Selected period",
            color: "var(--color-violet-500)",
          },
          earlier: { label: "Previous period", color: "var(--color-sky-500)" },
        }}
      >
        <LineChart
          data={series}
          margin={{ top: 8, left: 0, right: 12, bottom: 0 }}
          onMouseMove={(state) => {
            if (typeof state.activeTooltipIndex === "number")
              setHover(state.activeTooltipIndex);
          }}
          onMouseLeave={() => setHover(undefined)}
          onClick={(state) => {
            if (typeof state.activeTooltipIndex === "number")
              setPinned(state.activeTooltipIndex);
          }}
        >
          <CartesianGrid vertical={false} strokeDasharray="3 5" />
          <XAxis
            dataKey="day"
            tickFormatter={(day: string) => format(parseISO(day), "MMM d")}
            minTickGap={25}
            tickMargin={9}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            width={38}
            allowDecimals={false}
            domain={[0, (high: number) => Math.max(1, high)]}
            tickFormatter={(x: number) =>
              x.toLocaleString("en-US", { notation: "compact" })
            }
            tickLine={false}
            axisLine={false}
          />
          <ReferenceLine
            x={point.day}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 4"
          />
          <Line
            type="linear"
            dataKey="earlier"
            stroke="var(--color-earlier)"
            strokeDasharray="5 5"
            strokeWidth={2.5}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="linear"
            dataKey="selected"
            stroke="var(--color-selected)"
            strokeWidth={3}
            dot={{ r: 2, fill: "var(--color-selected)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
      <input
        type="range"
        aria-label="Compare through date"
        aria-valuetext={`${label(point.day)} versus ${label(previous.day)}`}
        min={0}
        max={last}
        value={index}
        onChange={(event) => {
          setHover(undefined);
          setPinned(event.currentTarget.valueAsNumber);
        }}
        className="my-1 h-7 w-full cursor-pointer accent-violet-500"
      />
      <dl
        className="grid grid-cols-2 items-center gap-3 rounded-2xl border bg-card/75 p-3 sm:grid-cols-[1fr_1fr_auto] sm:p-4"
        aria-live="polite"
      >
        <Reading point={point} period={data.current} metric={metric} />
        <Reading
          point={previous}
          period={data.previous}
          metric={metric}
          earlier
        />
        <div className="col-span-2 flex items-center justify-between gap-2 border-t pt-2 sm:col-span-1 sm:block sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
          <dt className="text-xs font-semibold text-muted-foreground">
            Difference so far
          </dt>
          <dd className="text-lg font-extrabold tabular-nums">
            {delta === 0
              ? "Level"
              : delta.toLocaleString("en-US", { signDisplay: "always" })}
          </dd>
        </div>
      </dl>
    </section>
  );
}
