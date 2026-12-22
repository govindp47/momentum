import { createFileRoute, Link } from "@tanstack/react-router";
import {
  addDays,
  format,
  parseISO,
  startOfMonth,
  subMonths,
  subYears,
} from "date-fns";
import { LockKeyhole, Trophy } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";
import {
  CollectionTally,
  StoneAtlas,
  TrophyChronicle,
  type TrophyTally,
} from "@/components/stride/achievement-collection-overview";
import { resolveAchievementEmblem } from "@/components/stride/icons";
import {
  TrophyTrailControls,
  type TrophySort,
  type TrophyStatus,
} from "@/components/stride/trophy-trail-controls";
import type { DateRange } from "@/components/stride/stride-date-range-control";
import { AchievementCard } from "@/components/ui/achievement-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatLocalDate,
  useAchievementCollection,
} from "@/hooks/queries/use-stride";
import { STONES, type StoneId } from "@/lib/stones";
import { cn } from "@/lib/utils";
import type {
  AchievementDetailResponse,
  AchievementResponse,
} from "@/types/stride";

export const Route = createFileRoute("/stride/achievements")({
  head: () => ({
    meta: [
      { title: "Achievements — Stride" },
      {
        name: "description",
        content:
          "Celebrate earned milestones and see what is within reach in Stride.",
      },
    ],
  }),
  component: StrideAchievementsPage,
});

interface TrophyEntry {
  award: AchievementResponse;
  detail: AchievementDetailResponse | undefined;
  date: Date | undefined;
  day: string | undefined;
  moments: number | null;
}

const trailGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.15rem),1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] sm:gap-x-5";

function StrideAchievementsPage() {
  const [status, setStatus] = useState<TrophyStatus>("earned");
  const [range, setRange] = useState<DateRange>({ kind: "30" });
  const [sort, setSort] = useState<TrophySort>("recent");
  const locked = status === "locked";

  const { collection, journeys, legacyQueries, detailsByJourney } =
    useAchievementCollection(locked);
  const lockQueries = [journeys, ...legacyQueries];
  const loadingLocks =
    locked && lockQueries.some((query) => !query.data && query.isPending);
  const failedLocks =
    locked && lockQueries.some((query) => !query.data && query.isError);
  const details = new Map(
    [...detailsByJourney.values()].flatMap((query) =>
      (query.data?.achievements ?? []).map(
        (detail) => [detail.key, detail] as const,
      ),
    ),
  );
  const entries = [
    ...(collection.data ?? []),
    ...legacyQueries.flatMap((query) =>
      (query.data ?? []).filter((award) => !award.is_unlocked),
    ),
  ].map((award): TrophyEntry => {
    const detail = details.get(award.key);
    const configured = award.key.startsWith("custom:");
    // Derived legacy trophies report the evaluation time instead of a historical unlock.
    const date =
      configured && award.unlocked_at ? parseISO(award.unlocked_at) : undefined;
    return {
      award,
      detail,
      date,
      day: date && formatLocalDate(date),
      moments:
        award.is_unlocked && configured && !detail
          ? null
          : (detail?.moments_earned ?? 0),
    };
  });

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
  const earned = entries.filter(({ award }) => award.is_unlocked);
  const visible = locked
    ? entries.filter(({ award }) => !award.is_unlocked)
    : earned.filter(
        ({ day }) => day && day >= bounds.start && day <= bounds.end,
      );
  const tally = summarize(earned);
  const filteredTally = summarize(visible);
  visible.sort((a, b) => {
    const byTitle = a.award.title.localeCompare(b.award.title);
    if (locked || sort === "title") return byTitle;
    const rewardOrder =
      sort === "moments" && filteredTally.moments !== null
        ? (b.moments ?? 0) - (a.moments ?? 0)
        : 0;
    const byDate = (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);
    return rewardOrder || (sort === "oldest" ? -byDate : byDate) || byTitle;
  });

  const months = Array.from({ length: 6 }, (_, index) => {
    const first = subMonths(startOfMonth(today), 5 - index);
    const month = format(first, "yyyy-MM");
    const monthTally = summarize(
      earned.filter(({ day }) => day?.startsWith(month)),
    );
    return {
      month,
      label: format(first, "MMM"),
      count: monthTally.count,
      moments: monthTally.moments,
    };
  });
  const missingQueries = new Set(
    earned.flatMap(({ award, moments }) => {
      const query =
        award.journey_id === null
          ? undefined
          : detailsByJourney.get(award.journey_id);
      return moments === null && query ? [query] : [];
    }),
  );
  const retryMoments = [...missingQueries].some((query) => !query.isFetching)
    ? () => {
        for (const query of missingQueries) {
          if (!query.isFetching) void query.refetch();
        }
      }
    : undefined;

  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-5 pb-12 md:space-y-6">
        <StridePageIntro
          icon={Trophy}
          eyebrow="QUIET PROOF"
          title="Achievements"
          description="Small markers of consistency, completion, and progress earned along the way."
        />

        <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <StoneAtlas />
          <div className="grid min-w-0 content-center gap-3">
            {collection.data ? (
              <>
                <CollectionTally tally={tally} />
                <TrophyChronicle months={months} retry={retryMoments} />
              </>
            ) : collection.isError ? (
              <div
                role="alert"
                className="rounded-3xl border border-border/70 bg-card p-6 text-center"
              >
                <p className="text-sm font-semibold">
                  Achievements unavailable
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 rounded-2xl"
                  disabled={collection.isFetching}
                  onClick={() => void collection.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              <div
                role="status"
                aria-label="Loading achievements"
                className="grid gap-3"
              >
                <Skeleton className="h-31 rounded-3xl" />
                <Skeleton className="h-39 rounded-3xl" />
              </div>
            )}
          </div>
        </div>

        {collection.data && (
          <section
            aria-labelledby="trophy-trail"
            className="relative isolate overflow-hidden rounded-3xl border border-violet-500/25 bg-card/80 p-3 shadow-sm sm:p-5"
          >
            <div
              aria-hidden="true"
              className="absolute inset-0 -z-10 bg-[linear-gradient(165deg,color-mix(in_oklab,var(--color-violet-500)_11%,transparent),transparent_45%),radial-gradient(circle,currentColor_1px,transparent_1.4px)] bg-size-[100%_100%,18px_18px] opacity-50 mask-[linear-gradient(black,transparent_22rem)] dark:opacity-25"
            />
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <h2
                id="trophy-trail"
                className="flex items-center gap-2 text-base font-bold tracking-tight sm:text-lg"
              >
                <span className="grid size-9 place-items-center rounded-2xl border border-violet-500/25 bg-violet-500/10">
                  <Trophy
                    aria-hidden="true"
                    className="size-4 text-violet-700 dark:text-violet-300"
                  />
                </span>
                Trophy trail
              </h2>
              <TrophyTrailControls
                status={status}
                setStatus={setStatus}
                range={range}
                setRange={setRange}
                sort={sort}
                setSort={setSort}
                bounds={bounds}
                today={end}
                canSortByMoments={filteredTally.moments !== null}
              />
            </div>

            <div className="mt-3 flex min-h-8 flex-wrap items-center justify-between gap-2 border-t border-violet-500/20 pt-2">
              <div aria-live="polite">
                {loadingLocks ? (
                  <Skeleton
                    role="status"
                    aria-label="Loading locked trophies"
                    className="h-4 w-34 rounded-full"
                  />
                ) : (
                  <CollectionTally
                    tally={filteredTally}
                    compact
                    locked={locked}
                  />
                )}
              </div>
              {failedLocks && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-2xl"
                  disabled={lockQueries.some(
                    (query) => query.isError && query.isFetching,
                  )}
                  onClick={() => {
                    for (const query of lockQueries) {
                      if (query.isError) void query.refetch();
                    }
                  }}
                >
                  Retry locked trophies
                </Button>
              )}
            </div>

            {visible.length > 0 ? (
              <ol
                className={cn(trailGrid, "mx-auto mt-3 pb-2")}
                style={{ maxWidth: `${Math.min(visible.length, 5) * 13}rem` }}
              >
                {visible.map(({ award, detail, date, moments }) => {
                  const query =
                    award.journey_id === null
                      ? undefined
                      : detailsByJourney.get(award.journey_id);
                  return (
                    <TrophyStop
                      key={award.key}
                      award={award}
                      detail={detail}
                      date={date}
                      moments={moments}
                      retry={
                        moments === null && query && !query.isFetching
                          ? () => void query.refetch()
                          : undefined
                      }
                    />
                  );
                })}
              </ol>
            ) : loadingLocks ? (
              <Skeleton className="mt-3 h-38 rounded-2xl" />
            ) : (
              !failedLocks && (
                <div className="mt-3 grid min-h-32 place-items-center rounded-2xl border border-dashed border-violet-500/25 bg-background/45 px-4 py-5 text-center">
                  <div>
                    {locked ? (
                      <LockKeyhole
                        aria-hidden="true"
                        className="mx-auto mb-2 size-4 text-muted-foreground"
                      />
                    ) : (
                      <Trophy
                        aria-hidden="true"
                        className="mx-auto mb-2 size-4 text-violet-700 dark:text-violet-300"
                      />
                    )}
                    <p className="text-sm font-semibold">
                      {locked
                        ? "No locked trophies"
                        : "No trophies in this stretch"}
                    </p>
                    {!locked && earned.length === 0 && (
                      <Button variant="link" size="sm" asChild>
                        <Link to="/stride/journeys">Explore journeys</Link>
                      </Button>
                    )}
                  </div>
                </div>
              )
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}

function summarize(entries: TrophyEntry[]): TrophyTally {
  const stones = new Map<StoneId, number>();
  let moments: number | null = 0;
  for (const { award, moments: reward } of entries) {
    stones.set(award.stone, (stones.get(award.stone) ?? 0) + 1);
    moments = moments === null || reward === null ? null : moments + reward;
  }
  return { count: entries.length, moments, stones };
}

function TrophyStop({
  award,
  detail,
  date,
  moments,
  retry,
}: {
  award: AchievementResponse;
  detail: AchievementDetailResponse | undefined;
  date: Date | undefined;
  moments: number | null;
  retry?: (() => void) | undefined;
}) {
  return (
    <li className="relative flex min-w-0 flex-col items-center">
      <div
        aria-hidden="true"
        className="absolute top-2 -inset-x-2.5 border-t border-dashed border-violet-500/40"
      />
      <span
        aria-hidden="true"
        className={cn(
          "relative mt-1 size-2.5 rotate-45 rounded-[2px] border bg-card ring-4 ring-card",
          award.is_unlocked
            ? cn(
                "bg-linear-to-br",
                STONES[award.stone].theme.gradient,
                STONES[award.stone].theme.border,
              )
            : "border-violet-500/35",
        )}
      />
      {date && award.unlocked_at ? (
        <time
          dateTime={award.unlocked_at}
          className="mt-1.5 mb-2 text-[10px] font-semibold tabular-nums text-muted-foreground"
        >
          {format(date, "MMM d, yyyy")}
        </time>
      ) : (
        <span aria-hidden="true" className="h-6" />
      )}
      <AchievementCard
        title={award.title}
        description={detail?.description || award.description}
        stone={award.stone}
        icon={resolveAchievementEmblem(award, detail)}
        earned={award.is_unlocked}
        earnedAt={date ? award.unlocked_at : undefined}
        moments={award.is_unlocked ? moments : 0}
        onRetryMoments={retry}
        journey={
          award.journey_id !== null && award.journey_name ? (
            <Link
              to="/stride/journeys/$journeyId"
              params={{ journeyId: String(award.journey_id) }}
            >
              {award.journey_name}
            </Link>
          ) : (
            award.journey_name
          )
        }
      />
    </li>
  );
}
