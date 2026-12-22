import { Portal as HoverCardPortal } from "@radix-ui/react-hover-card";
import { format, parseISO } from "date-fns";
import { Check, Flame, Gem, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { resolveAchievementEmblem } from "@/components/stride/icons";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/ui/app-icon";
import { MomentsAmount } from "@/components/ui/moments-amount";
import {
  ACHIEVEMENT_MINI_CARD_WIDTH as stoneButtonWidth,
  AchievementHoverCard,
  AchievementMiniCard,
} from "@/components/ui/achievement-card";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FacetedStone } from "@/components/ui/faceted-stone";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAchievementDetails,
  useAchievements,
  useRefreshAchievements,
} from "@/hooks/queries/use-stride";
import { useJourneyMomentsEarned } from "@/hooks/queries/use-moments";
import { cn } from "@/lib/utils";
import { formatMultiplier } from "@/lib/stride-rewards";
import type {
  AchievementDetailResponse,
  AchievementStone,
} from "@/types/stride";

const calendarCriteria = [
  "on_pace",
  "finish_active_days",
  "finish_streak",
  "weekly_rhythm",
];

const panelFrame =
  "relative isolate min-h-16 min-w-0 p-3.5 [--reward-cut:polygon(0_0,calc(100%_-_0.75rem)_0,100%_0.75rem,100%_100%,0.75rem_100%,0_calc(100%_-_0.75rem))] before:pointer-events-none before:absolute before:inset-0 before:-z-20 before:[clip-path:var(--reward-cut)] after:pointer-events-none after:absolute after:inset-px after:-z-10 after:[clip-path:var(--reward-cut)]";
const stoneOverlap = 14;
const overflowGap = 4;
const overflowBadgeClass =
  "inline-flex shrink-0 justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums";

type EarnedAchievement = {
  key: string;
  title: string;
  description: string;
  stone: AchievementStone;
  earnedAt: string | null;
  hint?: string;
  detail?: AchievementDetailResponse;
};

export function JourneyRewards({
  journeyId,
  archived,
}: {
  journeyId: number;
  archived: boolean;
}) {
  const rewards = useAchievementDetails(journeyId);
  const refresh = useRefreshAchievements();
  const hasCalendarAchievements = rewards.data?.achievements.some(
    ({ criterion }) =>
      criterion.version === 2 &&
      calendarCriteria.includes(criterion.criteria.kind),
  );

  return (
    <section
      aria-label="Journey rewards"
      className="@container mt-5 border-t border-(--journey-accent)/20 pt-4"
    >
      {rewards.data ? (
        <div className="grid gap-4 @min-[42rem]:grid-cols-[minmax(16rem,0.85fr)_minmax(0,1.35fr)] @min-[42rem]:gap-6">
          <MomentsBoost
            journeyId={journeyId}
            boostBps={rewards.data.boost.boost_bps}
          />
          {rewards.data.achievements.length > 0 ? (
            <AchievementCollection
              earned={rewards.data.achievements.flatMap(
                (achievement): EarnedAchievement[] =>
                  achievement.completed_at
                    ? [
                        {
                          key: achievement.key,
                          title: achievement.title,
                          description: achievement.description,
                          stone: achievement.stone,
                          earnedAt: achievement.completed_at,
                          detail: achievement,
                        },
                      ]
                    : [],
              )}
              total={rewards.data.achievements.length}
              action={
                hasCalendarAchievements &&
                !archived && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Check calendar achievements"
                    title="Check calendar achievements"
                    className="size-8 shrink-0 rounded-lg text-muted-foreground"
                    disabled={refresh.isPending}
                    onClick={() => refresh.mutate(journeyId)}
                  >
                    <RefreshCw
                      aria-hidden="true"
                      className={cn(
                        "size-3.5",
                        refresh.isPending && "motion-safe:animate-spin",
                      )}
                    />
                  </Button>
                )
              }
            />
          ) : (
            <LegacyJourneyAchievements journeyId={journeyId} />
          )}
        </div>
      ) : rewards.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-card/70 px-3 py-2">
          <p role="alert" className="text-xs text-muted-foreground">
            Could not load journey rewards.
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={rewards.isFetching}
            onClick={() => void rewards.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <Skeleton
          role="status"
          aria-label="Loading journey rewards"
          className="h-18 rounded-xl"
        />
      )}
      {refresh.isPending && (
        <p role="status" className="sr-only">
          Checking calendar achievements.
        </p>
      )}
      {refresh.isError && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {refresh.error.message}
        </p>
      )}
      {refresh.isSuccess && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          Calendar achievements checked.
        </p>
      )}
    </section>
  );
}

function MomentsBoost({
  journeyId,
  boostBps,
}: {
  journeyId: number;
  boostBps: number;
}) {
  const earned = useJourneyMomentsEarned(journeyId);
  const boosted = boostBps > 10_000;

  return (
    <div
      className={cn(
        panelFrame,
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-2",
        boosted
          ? "before:bg-amber-500/40 after:bg-[radial-gradient(ellipse_at_top_left,color-mix(in_oklab,var(--color-orange-500)_19%,var(--card)),var(--card)_78%)]"
          : "before:bg-border/70 after:bg-card",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          aria-hidden="true"
          className={cn(
            "relative grid size-10 shrink-0 place-items-center rounded-full border",
            boosted
              ? "border-orange-500/30 bg-orange-500/15 text-orange-700 dark:text-orange-300"
              : "border-border/70 bg-muted/50 text-muted-foreground",
          )}
        >
          {boosted && (
            <>
              <span className="absolute inset-1 rounded-full bg-orange-500/25 blur-lg motion-safe:animate-[pulse_4s_ease-in-out_infinite]" />
              <Sparkles className="absolute -top-1 -right-1 size-3 text-amber-600 dark:text-amber-300" />
            </>
          )}
          <Flame
            className={cn("relative size-5", boosted && "fill-orange-500/30")}
          />
        </div>
        <div>
          <h2 className="text-xs font-semibold text-muted-foreground">
            Moments boost
          </h2>
          <p
            aria-live="polite"
            className={cn(
              "mt-0.5 text-xl leading-none font-bold tracking-tight tabular-nums",
              boosted && "text-amber-800 dark:text-amber-300",
            )}
          >
            {formatMultiplier(boostBps)}
          </p>
        </div>
      </div>

      <div className="min-w-0 border-l border-border/70 pl-3 sm:pr-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <AppIcon name="moments" className="size-3.5" />
          Moments earned
        </h2>
        {earned.data !== undefined ? (
          <p
            aria-live="polite"
            className="mt-0.5 text-xl leading-none tracking-tight wrap-anywhere"
          >
            <MomentsAmount amount={earned.data} showIcon={false} />
          </p>
        ) : earned.isError ? (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs">
            <p role="alert" className="sr-only">
              Could not load Moments earned.
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-1.5"
              disabled={earned.isFetching}
              onClick={() => void earned.refetch()}
            >
              <RefreshCw aria-hidden="true" className="size-3" />
              Retry total
            </Button>
          </div>
        ) : (
          <Skeleton
            role="status"
            aria-label="Loading Moments earned"
            className="mt-1 h-4 w-12 rounded-sm"
          />
        )}
      </div>
    </div>
  );
}

function LegacyJourneyAchievements({ journeyId }: { journeyId: number }) {
  const achievements = useAchievements(journeyId);
  if (achievements.isPending) {
    return (
      <Skeleton
        role="status"
        aria-label="Loading journey achievements"
        className="h-18 rounded-xl"
      />
    );
  }
  if (achievements.isError && !achievements.data) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/65 bg-card/65 p-3.5">
        <p role="alert" className="text-xs text-muted-foreground">
          Could not load journey achievements.
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={achievements.isFetching}
          onClick={() => void achievements.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }
  const earned = (achievements.data ?? []).flatMap(
    (achievement): EarnedAchievement[] =>
      achievement.is_unlocked && achievement.unlocked_at
        ? [
            {
              key: achievement.key,
              title: achievement.title,
              description: achievement.description,
              stone: achievement.stone,
              earnedAt: achievement.unlocked_at,
            },
          ]
        : [],
  );
  return (
    <AchievementCollection
      earned={earned}
      total={earned.length === 0 ? 0 : undefined}
    />
  );
}

function AchievementCollection({
  earned,
  total,
  action,
}: {
  earned: EarnedAchievement[];
  total: number | undefined;
  action?: ReactNode;
}) {
  const laneRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState({ visible: 1, badgeWidth: 0 });
  const earnedCount = earned.length;

  useEffect(() => {
    const lane = laneRef.current;
    const badge = badgeRef.current;
    if (!lane || !badge) return;

    const measure = () => {
      const width = lane.getBoundingClientRect().width;
      const badgeWidth = badge.getBoundingClientRect().width;
      const stoneStep = stoneButtonWidth - stoneOverlap;
      const allStonesWidth = earnedCount * stoneStep + stoneOverlap;
      const visible =
        allStonesWidth <= width
          ? earnedCount
          : Math.max(
              0,
              Math.floor(
                (width - badgeWidth - overflowGap - stoneOverlap) / stoneStep,
              ),
            );
      setLayout({ visible, badgeWidth });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(lane);
    observer.observe(badge);
    return () => observer.disconnect();
  }, [earnedCount]);

  const visibleStones = [...earned]
    .sort((a, b) => (b.earnedAt ?? "").localeCompare(a.earnedAt ?? ""))
    .slice(0, layout.visible);
  const remaining = earnedCount - visibleStones.length;

  return (
    <div
      className={cn(
        panelFrame,
        "@container p-0 before:bg-(--journey-accent)/35 after:bg-[linear-gradient(110deg,var(--card),color-mix(in_oklab,var(--journey-accent)_8%,var(--card)))]",
      )}
    >
      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 p-3.5 @min-[17rem]:gap-x-3",
          action
            ? "@min-[17rem]:grid-cols-[auto_minmax(0,1fr)_auto]"
            : "@min-[17rem]:grid-cols-[auto_minmax(0,1fr)]",
        )}
      >
        <div className="col-start-1 row-start-1 min-w-0">
          <h2 className="text-xs font-semibold text-muted-foreground">
            Achievements
          </h2>
          <p
            aria-live="polite"
            className="mt-0.5 flex items-baseline gap-1.5 text-xs text-muted-foreground"
          >
            <span
              aria-hidden="true"
              className="text-xl leading-none font-bold text-foreground tabular-nums"
            >
              {earnedCount}
              {total !== undefined && (
                <span className="text-sm text-muted-foreground">/{total}</span>
              )}
            </span>
            <span aria-hidden="true">earned</span>
            <span className="sr-only">
              {total === undefined
                ? `${earnedCount} achievements earned`
                : `${earnedCount} of ${total} achievements earned`}
            </span>
          </p>
        </div>
        <div
          ref={laneRef}
          className="relative col-span-full row-start-2 flex h-14 min-w-0 items-center @min-[17rem]:col-span-1 @min-[17rem]:col-start-2 @min-[17rem]:row-start-1"
        >
          {earnedCount > 0 ? (
            <ul
              aria-label="Earned achievement stones"
              className="flex items-center"
            >
              {visibleStones.map((achievement, index) => (
                <li
                  key={achievement.key}
                  className="relative shrink-0 hover:z-20 focus-within:z-20"
                  style={{ marginInlineStart: index === 0 ? 0 : -stoneOverlap }}
                >
                  <AchievementStonePreview achievement={achievement} />
                </li>
              ))}
              {remaining > 0 && (
                <li
                  className={cn(overflowBadgeClass, "bg-(--journey-accent)/10")}
                  style={{
                    marginInlineStart:
                      visibleStones.length > 0 ? overflowGap : 0,
                    width: layout.badgeWidth || undefined,
                  }}
                >
                  <span aria-hidden="true">+{remaining.toLocaleString()}</span>
                  <span className="sr-only">
                    {remaining.toLocaleString()} more earned achievements
                  </span>
                </li>
              )}
            </ul>
          ) : (
            <Gem
              aria-hidden="true"
              className="mx-2 size-5 shrink-0 text-muted-foreground/70"
            />
          )}
          <span
            ref={badgeRef}
            aria-hidden="true"
            className={cn(
              overflowBadgeClass,
              "pointer-events-none invisible absolute right-0",
            )}
          >
            +{earnedCount.toLocaleString()}
          </span>
        </div>
        {action && (
          <div className="col-start-2 row-start-1 @min-[17rem]:col-start-3">
            {action}
          </div>
        )}
      </div>
    </div>
  );
}

export function AchievementStonePreview({
  achievement,
  estimatedMoments,
}: {
  achievement: EarnedAchievement;
  estimatedMoments?: number | undefined;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const Icon = resolveAchievementEmblem(achievement, achievement.detail);

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        if (open) setPreviewOpen(false);
        setDialogOpen(open);
      }}
    >
      <HoverCard
        open={previewOpen && !dialogOpen}
        onOpenChange={setPreviewOpen}
        openDelay={150}
        closeDelay={120}
      >
        <DialogTrigger asChild>
          <HoverCardTrigger asChild>
            <AchievementMiniCard
              title={achievement.title}
              stone={achievement.stone}
              icon={Icon}
            />
          </HoverCardTrigger>
        </DialogTrigger>
        <HoverCardPortal>
          <HoverCardContent
            sideOffset={8}
            collisionPadding={12}
            className="w-48 max-w-[calc(100vw-1.5rem)] rounded-4xl border-0 bg-transparent p-0 shadow-none"
          >
            <AchievementHoverCard
              title={achievement.title}
              description={achievement.description}
              stone={achievement.stone}
              icon={Icon}
              earned={Boolean(achievement.earnedAt)}
              earnedAt={achievement.earnedAt}
              moments={
                achievement.earnedAt
                  ? (achievement.detail?.moments_earned ?? 0)
                  : (estimatedMoments ?? null)
              }
            />
          </HoverCardContent>
        </HoverCardPortal>
      </HoverCard>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border-border/70 bg-card p-5 shadow-lg sm:max-w-sm"
      >
        <AchievementRewardCard achievement={achievement} dialog />
      </DialogContent>
    </Dialog>
  );
}

function AchievementRewardCard({
  achievement,
  dialog = false,
}: {
  achievement: EarnedAchievement;
  dialog?: boolean;
}) {
  const Icon = resolveAchievementEmblem(achievement, achievement.detail);
  const Title = dialog ? DialogTitle : "h3";
  const reward = achievement.detail?.moments_earned ?? 0;
  const progress = achievement.detail?.progress;

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex justify-center">
        <FacetedStone stone={achievement.stone} icon={Icon} size="medium" />
      </div>
      <div className="text-center">
        <Title className="text-base font-semibold tracking-tight wrap-anywhere">
          {achievement.title}
        </Title>
        {achievement.description && (
          <p className="mt-1 text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground">
            {achievement.description}
          </p>
        )}
      </div>
      {achievement.earnedAt ? (
        <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <Check aria-hidden="true" className="size-3.5 shrink-0" />
          Earned{" "}
          <time dateTime={achievement.earnedAt}>
            {format(parseISO(achievement.earnedAt.slice(0, 10)), "MMM d, yyyy")}
          </time>
        </p>
      ) : (
        <p className="text-center text-xs font-medium text-muted-foreground">
          {achievement.hint ?? "Yet to unlock"}
        </p>
      )}
      {(progress || reward) && (
        <dl className="space-y-1.5 border-t border-border/70 pt-2.5 text-xs">
          {progress && (
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">
                {progress.weekly_activity
                  ? "Qualifying weeks"
                  : "Recorded progress"}
              </dt>
              <dd className="tabular-nums">
                {progress.value.toLocaleString(undefined, {
                  maximumSignificantDigits: 21,
                })}{" "}
                /{" "}
                {progress.target.toLocaleString(undefined, {
                  maximumSignificantDigits: 21,
                })}
              </dd>
            </div>
          )}
          {reward > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <AppIcon name="moments" className="size-3.5" />
                Moments earned
              </dt>
              <dd className="font-semibold text-amber-800 tabular-nums dark:text-amber-300">
                <MomentsAmount
                  amount={reward}
                  showIcon={false}
                  signDisplay="always"
                />
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}
