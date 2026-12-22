import {
  Activity,
  CircleDot,
  Compass,
  Flag,
  Footprints,
  Map as MapIcon,
  Plus,
  Route,
  Signpost,
  Sparkles,
  Telescope,
  Zap,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type Ref,
} from "react";
import { JourneyActivityLabel } from "@/components/stride/journey-activity-calendar";
import { AchievementStonePreview } from "@/components/stride/journey-rewards";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAchievementDetails,
  useAchievementPreview,
  useJourneyFullHistory,
  useJourneyMilestones,
  useJourneyStats,
} from "@/hooks/queries/use-stride";
import { cn } from "@/lib/utils";
import type {
  AchievementDetailResponse,
  JourneyResponse,
  MilestoneResponse,
} from "@/types/stride";
import { buildJourneyPath, type JourneyStep } from "./journey-path-model";

export function JourneyPath({
  sectionRef,
  journey,
  logging,
  busy,
  onLogStep,
}: {
  sectionRef: Ref<HTMLElement>;
  journey: JourneyResponse;
  logging: boolean;
  busy: boolean;
  onLogStep: (
    milestoneId: number | undefined,
    trigger: HTMLButtonElement,
  ) => void;
}) {
  const history = useJourneyFullHistory(journey.id);
  const stats = useJourneyStats(journey.id);
  const hasChapters =
    journey.chapter_mode === "individual" || journey.is_milestone_based;
  const milestones = useJourneyMilestones(hasChapters ? journey.id : undefined);
  const rewards = useAchievementDetails(journey.id);
  const path = useMemo(() => {
    if (!history.data || !stats.data || (hasChapters && !milestones.data))
      return undefined;
    return buildJourneyPath(
      journey,
      stats.data.progress,
      milestones.data ?? [],
      history.data,
    );
  }, [hasChapters, history.data, journey, milestones.data, stats.data]);
  const steps = path?.current
    ? path.upcoming
      ? [path.current.milestoneId, path.upcoming.milestoneId]
      : [path.current.milestoneId]
    : [];
  const preview = useAchievementPreview(journey.id, steps);
  const model = useMemo(() => {
    if (!path) return undefined;
    const chapters = milestones.data ?? [];
    const achievements = rewards.data?.achievements ?? [];
    const byId = new Map(
      achievements.map((achievement) => [achievement.id, achievement]),
    );
    const projectedFor = (index: number) =>
      (preview.data?.[index] ?? []).flatMap((id) => byId.get(id) ?? []);
    const projected = { current: projectedFor(0), upcoming: projectedFor(1) };
    const previousEvent = path.previous?.event;
    const earnedByEvent = new Map<number, AchievementDetailResponse[]>();
    for (const achievement of achievements) {
      if (!achievement.completed_at || achievement.completion_event_id == null)
        continue;
      const group = earnedByEvent.get(achievement.completion_event_id) ?? [];
      group.push(achievement);
      earnedByEvent.set(achievement.completion_event_id, group);
    }
    return {
      ...path,
      chapters,
      earned: previousEvent ? (earnedByEvent.get(previousEvent.id) ?? []) : [],
      earnedByEvent,
      projected,
    };
  }, [path, milestones.data, rewards.data, preview.data]);

  // Keep the previous positions until the logging dialog closes so the move is visible.
  const [lastVisibleModel, setLastVisibleModel] = useState(model);
  useEffect(() => {
    if (!logging) setLastVisibleModel(model);
  }, [logging, model]);
  const displayed = logging ? (lastVisibleModel ?? model) : model;
  const error =
    !history.data && history.isError
      ? history
      : !stats.data && stats.isError
        ? stats
        : hasChapters && !milestones.data && milestones.isError
          ? milestones
          : undefined;

  return (
    <section
      ref={sectionRef}
      aria-labelledby="questline-heading"
      tabIndex={-1}
      className="@container scroll-mt-32 rounded-3xl border border-border/70 bg-card/80 p-4 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--journey-accent) md:p-6"
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/10">
          <Route
            aria-hidden="true"
            className="size-4 text-(--journey-accent)"
          />
        </span>
        <div>
          <h2
            id="questline-heading"
            className="text-base font-bold tracking-tight md:text-lg"
          >
            Questline
          </h2>
          <p className="text-xs text-muted-foreground">
            See how far you’ve come and make your next move.
          </p>
        </div>
      </div>
      {displayed ? (
        <div className="grid gap-4 @min-[50rem]:grid-cols-[minmax(0,2.25fr)_minmax(0,1fr)]">
          <PathStages
            journey={journey}
            estimatedMoments={rewards.data?.boost.achievement_moments}
            milestones={displayed.chapters}
            stages={[
              {
                role: "Previous",
                step: displayed.previous,
                rewards: displayed.earned,
              },
              {
                role: "Current",
                step: displayed.current,
                rewards: displayed.projected.current,
              },
              {
                role: "Upcoming",
                step: displayed.upcoming,
                rewards: displayed.projected.upcoming,
              },
            ]}
            busy={busy}
            onLogStep={onLogStep}
          />
          <FullTimeline
            journey={journey}
            milestones={displayed.chapters}
            steps={displayed.steps}
            currentKey={displayed.current?.key}
            previousKey={displayed.previous?.key}
            earnedByEvent={displayed.earnedByEvent}
          />
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <p role="alert">Could not load the questline.</p>
          <Button
            size="sm"
            variant="outline"
            disabled={error.isFetching}
            onClick={() => void error.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <Skeleton
          className="h-56 w-full rounded-2xl"
          role="status"
          aria-label="Loading questline"
        />
      )}
    </section>
  );
}

type Stage = {
  role: "Previous" | "Current" | "Upcoming";
  step: JourneyStep | undefined;
  rewards: AchievementDetailResponse[];
};

const stagePresentation = {
  Previous: { icon: Footprints, label: "Behind you" },
  Current: { icon: Compass, label: "Your move" },
  Upcoming: { icon: Telescope, label: "Up ahead" },
};

const accentTextClass =
  "text-[color-mix(in_oklab,var(--journey-accent)_55%,var(--foreground))]";

function PathStages({
  journey,
  estimatedMoments,
  milestones,
  stages,
  busy,
  onLogStep,
}: {
  journey: JourneyResponse;
  estimatedMoments?: number | undefined;
  milestones: MilestoneResponse[];
  stages: [Stage, Stage, Stage];
  busy: boolean;
  onLogStep: (
    milestoneId: number | undefined,
    trigger: HTMLButtonElement,
  ) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const previousCurrent = useRef<string | undefined>(undefined);
  const currentKey = stages[1].step?.key;

  useLayoutEffect(() => {
    const nextPositions = new Map<string, { x: number; y: number }>();
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    for (const item of listRef.current?.querySelectorAll<HTMLElement>(
      "[data-step]",
    ) ?? []) {
      const key = item.dataset["step"];
      if (!key) continue;
      const point = { x: item.offsetLeft, y: item.offsetTop };
      nextPositions.set(key, point);
      const previous = positions.current.get(key);
      if (
        reducedMotion ||
        previousCurrent.current === undefined ||
        currentKey === previousCurrent.current
      )
        continue;
      const x = previous ? previous.x - point.x : 18;
      const y = previous ? previous.y - point.y : 0;
      item.animate(
        [
          { transform: `translate(${x}px, ${y}px)`, opacity: previous ? 1 : 0 },
          { transform: "translate(0, 0)", opacity: 1 },
        ],
        { duration: 360, easing: "cubic-bezier(.2,.75,.25,1)" },
      );
    }
    positions.current = nextPositions;
    previousCurrent.current = currentKey;
  }, [currentKey, stages]);

  return (
    <div className="min-w-0 rounded-2xl border border-(--journey-accent)/20 bg-[radial-gradient(ellipse_at_50%_0%,color-mix(in_oklab,var(--journey-accent)_14%,var(--card)),var(--card)_75%)] px-1 py-4 @min-[30rem]:px-3 @min-[30rem]:py-5">
      <ol
        ref={listRef}
        aria-label="Quest levels"
        className="relative grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]"
      >
        {stages.map(({ role, step, rewards }) => {
          const isPrevious = role === "Previous";
          const isCurrent = role === "Current";
          const { icon: Icon, label } = stagePresentation[role];
          const Marker = isCurrent && step ? "button" : "span";
          const key = step?.key ?? role;
          const action = journey.is_milestone_based
            ? "Clear checkpoint"
            : step?.milestoneId
              ? "Record completion"
              : journey.is_count_based
                ? "Record a round"
                : "Add progress";
          return (
            <li
              key={key}
              data-step={key}
              aria-current={isCurrent && step ? "step" : undefined}
              className="relative flex min-w-0 flex-col items-center text-center"
            >
              <p
                className={cn(
                  "flex h-8 items-end px-1 pb-1 text-[10px] font-bold tracking-wide text-pretty text-muted-foreground uppercase",
                  isPrevious &&
                    step &&
                    "text-emerald-700 dark:text-emerald-300",
                  isCurrent && accentTextClass,
                )}
              >
                {isCurrent && !step ? "At a glance" : label}
              </p>
              <div className="flex h-14 w-full items-center">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-0.5 flex-1",
                    isCurrent && "bg-(--journey-accent)/55",
                    role === "Upcoming" && "bg-border",
                  )}
                />
                <Marker
                  {...(isCurrent && step
                    ? {
                        type: "button" as const,
                        disabled: !journey.accepts_progress || busy,
                        onClick: (event: MouseEvent<HTMLButtonElement>) =>
                          onLogStep(step.milestoneId, event.currentTarget),
                        "aria-label": journey.is_milestone_based
                          ? `Clear ${step.title}`
                          : `Open progress form for ${step.title}`,
                      }
                    : {})}
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full border bg-card text-muted-foreground shadow-sm @min-[30rem]:size-9",
                    isPrevious &&
                      step &&
                      "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                    isCurrent &&
                      "size-12 border-2 border-(--journey-accent)/80 bg-(--journey-accent)/10 text-(--journey-accent) ring-4 ring-(--journey-accent)/10 @min-[30rem]:size-14",
                    isCurrent &&
                      step &&
                      "cursor-pointer transition-colors hover:bg-(--journey-accent)/20 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed",
                    role === "Upcoming" &&
                      "border-dashed border-muted-foreground/50 bg-muted/50",
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={isCurrent ? "size-6" : "size-4"}
                  />
                </Marker>
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-0.5 flex-1",
                    isPrevious &&
                      (step
                        ? "bg-linear-to-r from-emerald-500/60 to-(--journey-accent)/55"
                        : "bg-(--journey-accent)/55"),
                    isCurrent && "bg-border",
                  )}
                />
              </div>
              <div className="mt-3 flex w-full min-w-0 flex-1 flex-col items-center px-1 @min-[30rem]:px-2">
                <h3
                  className={cn(
                    "max-w-full text-xs font-semibold text-balance wrap-anywhere",
                    isCurrent && "text-sm font-bold",
                    role === "Upcoming" && "text-muted-foreground",
                  )}
                >
                  {step?.title ??
                    (isCurrent
                      ? journey.is_completed || stages[0].step
                        ? "Trail cleared"
                        : "Awaiting a checkpoint"
                      : isPrevious
                        ? "Trailhead"
                        : "Finish line")}
                </h3>
                {step && (
                  <StepDetail
                    step={step}
                    journey={journey}
                    milestones={milestones}
                  />
                )}
                {isCurrent && step && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!journey.accepts_progress || busy}
                    onClick={(event) =>
                      onLogStep(step.milestoneId, event.currentTarget)
                    }
                    aria-label={`${busy ? "Recording" : action} for ${step.title}`}
                    className="mt-3 h-auto min-h-9 max-w-full gap-1.5 rounded-3xl border border-(--journey-accent)/40 bg-[color-mix(in_oklab,var(--journey-accent)_35%,var(--foreground))] px-2 py-1.5 text-xs whitespace-normal text-background shadow-sm hover:bg-[color-mix(in_oklab,var(--journey-accent)_20%,var(--foreground))] @min-[30rem]:px-4"
                  >
                    <Plus
                      aria-hidden="true"
                      className="hidden @min-[30rem]:block"
                    />
                    {busy ? "Recording…" : action}
                  </Button>
                )}
                {rewards.length > 0 && (
                  <div className="mt-auto min-w-0 max-w-full pt-3">
                    <p
                      className={cn(
                        "flex flex-wrap items-center justify-center gap-1 text-[10px] font-semibold",
                        isPrevious
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-amber-700 dark:text-amber-300",
                      )}
                    >
                      <Sparkles aria-hidden="true" className="size-3" />
                      {isPrevious ? "Earned" : "Within reach"}
                    </p>
                    <AchievementTokens
                      rewards={rewards}
                      earned={isPrevious}
                      estimatedMoments={estimatedMoments}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function AchievementTokens({
  rewards,
  earned,
  estimatedMoments,
}: {
  rewards: AchievementDetailResponse[];
  earned: boolean;
  estimatedMoments?: number | undefined;
}) {
  return (
    <ul
      aria-label={earned ? "Achievements earned" : "Possible achievements"}
      className="mt-auto flex max-w-full gap-1 overflow-x-auto pt-4 pb-1"
    >
      {rewards.map((achievement) => (
        <li
          key={achievement.key}
          className={cn("shrink-0", !earned && "opacity-65 grayscale-[0.35]")}
        >
          <AchievementStonePreview
            estimatedMoments={estimatedMoments}
            achievement={{
              ...achievement,
              earnedAt: achievement.completed_at,
              detail: achievement,
              ...(earned
                ? {}
                : {
                    hint: "This step can unlock the reward if it meets the requirement.",
                  }),
            }}
          />
        </li>
      ))}
    </ul>
  );
}

function StepDetail({
  step,
  journey,
  milestones,
  showAmount = true,
}: {
  step: JourneyStep;
  journey: JourneyResponse;
  milestones: MilestoneResponse[];
  showAmount?: boolean;
}) {
  return (
    <div className="space-y-1 text-xs text-muted-foreground wrap-anywhere">
      {showAmount &&
        step.event &&
        !step.milestoneId &&
        !journey.is_count_based && (
          <p className="mt-1 font-medium text-foreground">
            <JourneyActivityLabel
              event={step.event}
              unit={journey.unit}
              milestones={milestones}
            />
          </p>
        )}
      {step.detail && <p className="mt-1 line-clamp-2">{step.detail}</p>}
      {step.event?.note && (
        <p className="mt-1 line-clamp-2">{step.event.note}</p>
      )}
      {step.date && (
        <time dateTime={step.date} className="mt-1 block">
          {new Date(step.date).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </time>
      )}
    </div>
  );
}

function FullTimeline({
  journey,
  milestones,
  steps,
  currentKey,
  previousKey,
  earnedByEvent,
}: {
  journey: JourneyResponse;
  milestones: MilestoneResponse[];
  steps: JourneyStep[];
  currentKey: string | undefined;
  previousKey: string | undefined;
  earnedByEvent: Map<number, AchievementDetailResponse[]>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLLIElement>(null);
  const anchor = currentKey ?? previousKey;
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const marker = markerRef.current;
    if (!scroller || !marker) return;
    scroller.scrollTop +=
      marker.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      (scroller.clientHeight - marker.offsetHeight) / 2;
  }, [anchor]);

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-(--journey-accent)/20 bg-card">
      <h3 className="flex items-center gap-2 border-b border-(--journey-accent)/15 bg-(--journey-accent)/5 px-3 py-2.5 text-sm font-semibold">
        <MapIcon
          aria-hidden="true"
          className="size-4 text-(--journey-accent)"
        />
        Level map
      </h3>
      <div
        ref={scrollRef}
        tabIndex={0}
        aria-label="Scroll through the level map"
        role="region"
        className="h-72 overflow-y-auto overscroll-contain rounded-b-2xl px-3 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {steps.length ? (
          <ol className="py-2">
            {steps.map((step, index) => {
              const isCurrent = step.key === currentKey;
              const first = index === 0;
              const last = index === steps.length - 1;
              const Marker = first
                ? Signpost
                : last
                  ? Flag
                  : isCurrent
                    ? Compass
                    : step.recorded
                      ? Footprints
                      : Telescope;
              const amountEvent =
                !step.milestoneId && !journey.is_count_based
                  ? step.event
                  : undefined;
              const earned = step.event
                ? (earnedByEvent.get(step.event.id) ?? [])
                : [];
              return (
                <li
                  key={step.key}
                  ref={step.key === anchor ? markerRef : undefined}
                  aria-current={isCurrent ? "step" : undefined}
                  className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2"
                >
                  <div
                    aria-hidden="true"
                    className="flex flex-col items-center"
                  >
                    <span
                      className={cn(
                        "h-3 w-0.5",
                        !first &&
                          (step.recorded || isCurrent
                            ? "bg-(--journey-accent)/40"
                            : "bg-border"),
                      )}
                    />
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full border bg-card text-muted-foreground",
                        step.recorded &&
                          "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                        isCurrent &&
                          "border-(--journey-accent)/70 bg-(--journey-accent)/10 text-(--journey-accent) ring-2 ring-(--journey-accent)/10",
                      )}
                    >
                      <Marker className="size-3.5" />
                    </span>
                    <span
                      className={cn(
                        "w-0.5 flex-1",
                        !last &&
                          (steps[index + 1]?.recorded ||
                          steps[index + 1]?.key === currentKey
                            ? "bg-(--journey-accent)/40"
                            : "bg-border"),
                      )}
                    />
                  </div>
                  <div
                    className={cn(
                      "my-1 min-w-0 rounded-xl border border-transparent px-2.5 py-2",
                      isCurrent &&
                        "border-(--journey-accent)/30 bg-(--journey-accent)/8 shadow-sm",
                    )}
                  >
                    <p className="flex min-h-6 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-semibold wrap-anywhere">
                      <span>
                        {amountEvent ? (
                          <JourneyActivityLabel
                            event={amountEvent}
                            unit={journey.unit}
                            milestones={milestones}
                          />
                        ) : (
                          step.title
                        )}
                      </span>
                      {isCurrent && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-[10px] font-semibold",
                            accentTextClass,
                          )}
                        >
                          <Zap aria-hidden="true" className="size-3" /> In focus
                        </span>
                      )}
                    </p>
                    <StepDetail
                      step={step}
                      journey={journey}
                      milestones={milestones}
                      showAmount={false}
                    />
                    {earned.length > 0 && (
                      <AchievementTokens rewards={earned} earned />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="py-4 text-xs text-muted-foreground">
            Your checkpoints will appear here.
          </p>
        )}
      </div>
    </section>
  );
}
