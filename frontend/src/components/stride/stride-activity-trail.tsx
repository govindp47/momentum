import { format, parseISO } from "date-fns";
import { Footprints } from "lucide-react";
import { useState } from "react";
import type { ActivityEntry } from "@/components/stride/stride-activity-model";
import { AchievementTallyCard } from "@/components/ui/achievement-card";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { MomentsAmount } from "@/components/ui/moments-amount";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn } from "@/lib/utils";

const pageSize = 40;

export function StrideActivityTrail({
  days,
  count,
}: {
  days: [string, ActivityEntry[]][];
  count: number;
}) {
  const [limit, setLimit] = useState(pageSize);
  let remaining = limit;

  return (
    <>
      <div className="space-y-4">
        {days.map(([day, activities]) => {
          if (remaining <= 0) return null;
          const visible = activities.slice(0, remaining);
          remaining -= visible.length;
          const date = parseISO(day);
          return (
            <section key={day} aria-labelledby={`activity-${day}`}>
              <h3
                id={`activity-${day}`}
                className="mb-3 mt-8 flex items-center gap-2.5 pl-2 after:min-w-3 after:flex-1 after:border-t after:border-dashed after:border-violet-500/30"
              >
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rotate-45 rounded-[2px] border border-violet-500/60 bg-violet-500/25 ring-4 ring-violet-500/8"
                />
                <time
                  dateTime={day}
                  className="flex flex-wrap items-baseline gap-x-1.5 rounded-full border border-violet-500/20 bg-violet-500/8 px-2.5 py-1 text-xs font-semibold"
                >
                  <span className="text-violet-700 dark:text-violet-300">
                    {format(date, "EEEE")}
                  </span>
                  <span className="text-muted-foreground">
                    {format(date, "MMM d, yyyy")}
                  </span>
                </time>
              </h3>
              <ul className="space-y-2.5">
                {visible.map((activity) => (
                  <ActivityRow key={activity.id} activity={activity} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {count > pageSize && (
        <div className="mt-4 flex items-center justify-end">
          <Button
            aria-disabled={limit >= count}
            variant="outline"
            size="sm"
            className="rounded-2xl aria-disabled:pointer-events-none aria-disabled:opacity-50"
            onClick={() => {
              if (limit < count) setLimit(limit + pageSize);
            }}
          >
            {limit < count ? "Show more" : "All activities shown"}
          </Button>
        </div>
      )}
    </>
  );
}

function ActivityRow({ activity }: { activity: ActivityEntry }) {
  const category = journeyCategoryMetadata[activity.journey.category];
  const CategoryIcon = category.icon;

  return (
    <li
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 rounded-3xl border border-border/65 bg-card px-3 py-2.5",
        "bg-[linear-gradient(105deg,color-mix(in_oklab,var(--journey-accent)_8%,transparent),transparent_40%)]",
        "sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:gap-x-3 sm:px-3.5",
        category.accentClass,
      )}
    >
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full border",
          category.borderClass,
          category.backgroundClass,
          category.iconClass,
        )}
      >
        <Footprints aria-hidden="true" className="size-4" />
      </span>
      <div className="min-w-0 self-center">
        <p className="text-sm font-bold tracking-tight wrap-anywhere">
          {activity.title}
        </p>
        {activity.note && (
          <p className="mt-0.5 text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground">
            {activity.note}
          </p>
        )}
      </div>
      <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 sm:contents">
        <ActivityRewards
          achievements={activity.achievements}
          moments={activity.moments}
        />
        <span className="ml-auto flex min-w-0 items-center gap-1.5 text-xs font-medium wrap-anywhere text-muted-foreground sm:col-start-4 sm:justify-self-end sm:text-right">
          <CategoryIcon
            aria-hidden="true"
            className={cn("size-3.5 shrink-0", category.iconClass)}
          />
          {activity.journey.name}
        </span>
      </div>
    </li>
  );
}

export function ActivityRewards({
  achievements,
  moments,
  showEmpty = false,
}: {
  achievements: number | null;
  moments: number | null;
  showEmpty?: boolean;
}) {
  if (!showEmpty && !achievements && !moments) return null;
  return (
    <div className="flex shrink-0 items-center gap-x-2.5 text-xs font-bold whitespace-nowrap tabular-nums">
      {(showEmpty || Boolean(achievements)) && (
        <div
          role="img"
          aria-label={
            achievements === null
              ? "Achievement total unavailable"
              : `${achievements.toLocaleString()} ${achievements === 1 ? "achievement" : "achievements"}`
          }
          className="inline-flex items-center gap-1.5"
        >
          <AchievementTallyCard scale={0.38} />
          {achievements?.toLocaleString() ?? "—"}
        </div>
      )}
      {moments === null ? (
        <span
          role="img"
          aria-label="Moments total unavailable"
          className="inline-flex items-center gap-1 text-muted-foreground"
        >
          <AppIcon name="moments" className="size-[1.15em]" /> —
        </span>
      ) : (
        (showEmpty || moments > 0) && (
          <MomentsAmount
            amount={moments}
            role="img"
            aria-label={`${moments.toLocaleString()} Moments`}
            className="gap-1"
          />
        )
      )}
    </div>
  );
}
