import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  Flag,
  Edit3,
  Flame,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  Target,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ProgressDialog } from "@/components/stride/progress-dialog";
import { JourneyActivityCalendar } from "@/components/stride/journey-activity-calendar";
import { JourneyRewards } from "@/components/stride/journey-rewards";
import { JourneyPath } from "@/components/stride/journey-path";
import { JourneyAchievementTrail } from "@/components/stride/journey-achievement-trail";
import { JourneyEditor } from "@/components/stride/journey-editor";
import { resolveJourneyIcon } from "@/components/stride/icons";
import { formatValue } from "@/components/stride/journey-card";
import {
  useJourney,
  useJourneyMilestones,
  useJourneyStats,
  usePauseJourney,
  useResumeJourney,
  useStartJourney,
  useRestartJourney,
  useConnectedJourneys,
  useArchiveJourney,
  useRestoreJourney,
  useCompleteMilestone,
} from "@/hooks/queries/use-stride";
import { cn, formatPercentage } from "@/lib/utils";
import { journeyCategoryMetadata } from "@/lib/journey-categories";

const journeyOptionClass =
  "cursor-pointer rounded-2xl border border-border/60 bg-card/60 px-2.5 py-2 text-xs font-semibold focus:bg-accent/60";

export const Route = createFileRoute("/stride/journeys/$journeyId")({
  head: () => ({
    meta: [
      { title: "Journey detail — Stride" },
      {
        name: "description",
        content:
          "Review progress, milestones, pace, and activity for a Stride journey.",
      },
    ],
  }),
  component: JourneyDetailPage,
});

function JourneyDetailPage() {
  const { journeyId: journeyIdStr } = Route.useParams();
  const journeyId = parseInt(journeyIdStr, 10);
  const navigate = useNavigate();

  const {
    data: journey,
    isLoading: journeyLoading,
    error: journeyError,
  } = useJourney(journeyId);
  const milestoneQuery = useJourneyMilestones(
    journeyId > 0 ? journeyId : undefined,
  );
  const { data: milestones } = milestoneQuery;
  const statsQuery = useJourneyStats(journeyId);
  const { data: stats } = statsQuery;
  const runs = useConnectedJourneys(journeyId);

  const pauseJourney = usePauseJourney();
  const resumeJourney = useResumeJourney();
  const startJourney = useStartJourney();
  const restartJourney = useRestartJourney();
  const archiveJourney = useArchiveJourney();
  const restoreJourney = useRestoreJourney();
  const completeMilestone = useCompleteMilestone();

  const [logOpen, setLogOpen] = useState(false);
  const [logMilestoneId, setLogMilestoneId] = useState<number>();
  const questlineRef = useRef<HTMLElement>(null);
  const journeyHeadingRef = useRef<HTMLHeadingElement>(null);
  const logTriggerRef = useRef<HTMLButtonElement>(null);
  const journeyOptionsRef = useRef<HTMLButtonElement>(null);
  const editTriggerRef = useRef<HTMLElement | null>(null);
  const [editor, setEditor] = useState<{ checkpointId?: number }>();

  if (!Number.isFinite(journeyId) || journeyId <= 0) {
    return (
      <AppShell subApp="stride">
        <div className="mx-auto w-full max-w-5xl animate-fade-up pb-12">
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card/80 p-10 text-center shadow-sm backdrop-blur-sm">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-status-no/25 bg-status-no/10">
              <Target className="h-4 w-4 text-status-no" />
            </div>
            <h1 className="mt-4 text-lg font-bold tracking-tight">
              Invalid journey
            </h1>
            <Button asChild className="mt-5 rounded-lg">
              <Link to="/stride/journeys">Back to journeys</Link>
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  if (journeyLoading) {
    return (
      <AppShell subApp="stride">
        <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-5 pb-12">
          <Skeleton className="h-7 w-28 rounded-lg" />
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      </AppShell>
    );
  }

  if (journeyError || !journey) {
    return (
      <AppShell subApp="stride">
        <div className="mx-auto w-full max-w-5xl animate-fade-up pb-12">
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card/80 p-10 text-center shadow-sm backdrop-blur-sm">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-status-no/20 bg-status-no/10">
              <Target className="h-4 w-4 text-status-no" />
            </div>
            <h1 className="mt-4 text-lg font-bold tracking-tight">
              Journey not found
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              This journey may have been removed or is no longer available.
            </p>
            <Button asChild className="mt-5 rounded-lg">
              <Link to="/stride/journeys">Back to journeys</Link>
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  const category = journeyCategoryMetadata[journey.category];
  const planned = journey.status === "planned";
  const completed = journey.status === "completed";
  const canPlanAnotherRun =
    completed &&
    runs.isSuccess &&
    !runs.isFetching &&
    runs.data.every((run) => run.is_completed);
  const lifecycleActions = [
    startJourney,
    restartJourney,
    pauseJourney,
    resumeJourney,
    archiveJourney,
    restoreJourney,
  ];
  const lifecyclePending = lifecycleActions.some((action) => action.isPending);
  const lifecycleError = lifecycleActions.reduce((latest, action) =>
    action.submittedAt > latest.submittedAt ? action : latest,
  ).error;
  const Icon = resolveJourneyIcon(journey.category, journey.tracking_method);
  const percentage =
    stats?.progress.percentage ?? (journey.is_completed ? 100 : 0);
  const currentValue = stats?.progress.current_value ?? 0;

  const handleCompleteMilestone = (milestoneId: number) => {
    completeMilestone.mutate(
      { journeyId: journey.id, milestoneId, payload: {} },
      {
        onSuccess: () => toast.success("Milestone completed!"),
        onError: () => toast.error("Failed to complete milestone"),
      },
    );
  };

  const handlePlanAnotherRun = () => {
    restartJourney.mutate(journey.id, {
      onSuccess: (run) => {
        toast.success("Your next run is on deck");
        void navigate({
          to: "/stride/journeys/$journeyId",
          params: { journeyId: String(run.id) },
        });
      },
    });
  };

  const handleLogProgress = () => {
    const questline = questlineRef.current;
    if (!questline) return;
    questline.focus({ preventScroll: true });
    questline.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };

  const formattedTargetDate = journey.target_date
    ? new Date(journey.target_date + "T00:00:00").toLocaleDateString(
        undefined,
        {
          month: "short",
          day: "numeric",
          year: "numeric",
        },
      )
    : null;

  const formattedStartDate = journey.start_date
    ? new Date(journey.start_date + "T00:00:00").toLocaleDateString(undefined, {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "—";

  return (
    <AppShell subApp="stride">
      <div
        className={cn(
          "mx-auto w-full max-w-5xl animate-fade-up space-y-4 pb-12 md:space-y-5",
          category.accentClass,
        )}
      >
        <Link
          to="/stride/journeys"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[14px] font-semibold text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground"
        >
          <ArrowLeft className="h-5 w-5" />
          All journeys
        </Link>

        <header className="relative isolate overflow-hidden rounded-3xl border border-(--journey-accent)/30 bg-card/80 p-5 shadow-sm md:p-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_33%,transparent),transparent_68%),linear-gradient(125deg,color-mix(in_oklab,var(--journey-accent)_11%,transparent),transparent_57%)] dark:bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_28%,transparent),transparent_68%),linear-gradient(125deg,color-mix(in_oklab,var(--journey-accent)_10%,transparent),transparent_57%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 -z-10 h-full w-2/3 bg-[radial-gradient(circle,var(--journey-accent)_0.8px,transparent_1.3px)] bg-size-[18px_18px] opacity-25 mask-[radial-gradient(ellipse_at_top_right,black,transparent_68%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 right-14 -z-10 hidden size-56 rotate-12 items-center justify-center text-(--journey-accent) opacity-25 md:flex"
          >
            <div className="absolute inset-0 rounded-[2.5rem] border border-current/50" />
            <div className="absolute inset-5 rounded-[2rem] border border-current/70" />
            <div className="absolute inset-10 rounded-[1.5rem] border border-current" />
            <Icon className="size-20" strokeWidth={1.1} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2.5">
            <div className="contents">
              <div className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-2 rounded-2xl border border-(--journey-accent)/30 bg-card/75 px-2.5 py-1.5 text-xs font-semibold">
                  <Icon
                    className="size-4 shrink-0 text-(--journey-accent)"
                    aria-hidden="true"
                  />
                  {category.label}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground capitalize">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      journey.is_active && "bg-(--journey-accent)",
                      journey.is_paused && "bg-status-warning",
                      journey.is_completed && "bg-status-success",
                      (journey.is_archived || planned) && "bg-muted-foreground",
                    )}
                  />
                  {planned ? "On deck" : journey.status}
                </span>
                {journey.run_number != null && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground tabular-nums">
                    <Repeat2
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-violet-600 dark:text-violet-400"
                    />
                    Run {journey.run_number}
                  </span>
                )}
              </div>

              <h1
                ref={journeyHeadingRef}
                tabIndex={-1}
                className="col-span-full row-start-2 mt-3.5 max-w-2xl text-3xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-4xl"
              >
                {journey.name}
              </h1>

              {journey.description && (
                <p className="col-span-full row-start-3 mt-2 max-w-xl text-sm leading-relaxed wrap-anywhere text-muted-foreground">
                  {journey.description}
                </p>
              )}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={journeyOptionsRef}
                  variant="ghost"
                  size="icon"
                  aria-label="Journey options"
                  disabled={lifecyclePending}
                  className="col-start-2 row-start-1 size-9 rounded-2xl border border-(--journey-accent)/25 bg-card/55 hover:bg-card"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent
                align="end"
                sideOffset={8}
                collisionPadding={12}
                className="w-44 space-y-1 rounded-3xl border-border/70 bg-card/95 p-1.5 shadow-lg backdrop-blur-sm"
              >
                {!journey.is_archived && (
                  <>
                    <DropdownMenuItem
                      className={journeyOptionClass}
                      onSelect={() => {
                        editTriggerRef.current = journeyOptionsRef.current;
                        setEditor({});
                      }}
                    >
                      <Edit3 className="size-3.5" />
                      Edit
                    </DropdownMenuItem>

                    {!planned && <DropdownMenuSeparator />}
                  </>
                )}

                {journey.is_active && (
                  <DropdownMenuItem
                    className={journeyOptionClass}
                    onSelect={() =>
                      pauseJourney.mutate(journey.id, {
                        onSuccess: () => toast.success("Journey paused"),
                        onError: () => toast.error("Failed to pause"),
                      })
                    }
                  >
                    <Pause className="size-3.5" />
                    Pause
                  </DropdownMenuItem>
                )}

                {journey.is_paused && (
                  <DropdownMenuItem
                    className={journeyOptionClass}
                    onSelect={() =>
                      resumeJourney.mutate(journey.id, {
                        onSuccess: () => toast.success("Journey resumed"),
                        onError: () => toast.error("Failed to resume"),
                      })
                    }
                  >
                    <Play className="size-3.5" />
                    Resume
                  </DropdownMenuItem>
                )}

                {!journey.is_archived && !planned && (
                  <>
                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      className={cn(
                        journeyOptionClass,
                        "text-destructive focus:bg-destructive/10 focus:text-destructive",
                      )}
                      onSelect={() =>
                        archiveJourney.mutate(journey.id, {
                          onSuccess: () => {
                            toast.success("Journey archived");
                            void navigate({ to: "/stride/journeys" });
                          },
                          onError: () => toast.error("Failed to archive"),
                        })
                      }
                    >
                      <Archive className="size-3.5" />
                      Archive
                    </DropdownMenuItem>
                  </>
                )}

                {journey.is_archived && (
                  <DropdownMenuItem
                    className={journeyOptionClass}
                    onSelect={() =>
                      restoreJourney.mutate(journey.id, {
                        onSuccess: (restored) =>
                          toast.success(
                            `Journey restored to ${restored.status}`,
                          ),
                        onError: () => toast.error("Failed to restore"),
                      })
                    }
                  >
                    <RotateCcw className="size-3.5" />
                    Restore
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="mt-6 grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto] md:gap-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  Progress
                </span>
                {stats ? (
                  <>
                    <span className="text-2xl font-bold tracking-tight tabular-nums">
                      {formatPercentage(percentage)}
                    </span>
                    <span className="text-xs wrap-anywhere text-muted-foreground tabular-nums">
                      {formatValue(currentValue)} /{" "}
                      {formatValue(journey.target_value)}
                      {journey.unit ? ` ${journey.unit}` : ""}
                    </span>
                  </>
                ) : statsQuery.isError ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={statsQuery.isFetching}
                    onClick={() => void statsQuery.refetch()}
                  >
                    Retry progress
                  </Button>
                ) : (
                  <Skeleton
                    className="h-7 w-24 rounded-md"
                    aria-label="Loading progress"
                    role="status"
                  />
                )}
              </div>
              <Progress
                aria-label="Journey progress"
                value={stats || journey.is_completed ? percentage : null}
                className="mt-2.5 h-2.5 bg-card/75 ring-1 ring-(--journey-accent)/20 [&>div]:bg-(--journey-accent)"
              />
              {stats && currentValue < journey.target_value && (
                <p className="mt-2 text-xs wrap-anywhere text-muted-foreground">
                  {formatValue(journey.target_value - currentValue)}
                  {journey.unit ? ` ${journey.unit}` : ""} remaining
                </p>
              )}
            </div>

            {planned && (
              <Button
                disabled={lifecyclePending}
                onClick={() =>
                  startJourney.mutate(journey.id, {
                    onSuccess: () => {
                      toast.success("Journey started");
                      journeyHeadingRef.current?.focus({ preventScroll: true });
                    },
                    onError: (error) =>
                      toast.error(error.message || "Failed to start journey"),
                  })
                }
                className="justify-self-start rounded-3xl shadow-sm sm:self-center"
              >
                <Play className="size-4" aria-hidden="true" />
                {startJourney.isPending ? "Starting…" : "Start journey"}
              </Button>
            )}
            {journey.is_paused && (
              <Button
                disabled={lifecyclePending}
                onClick={() =>
                  resumeJourney.mutate(journey.id, {
                    onSuccess: () => toast.success("Journey resumed"),
                    onError: () => toast.error("Failed to resume"),
                  })
                }
                className="justify-self-start rounded-3xl shadow-sm sm:self-center"
              >
                <Play className="size-4" aria-hidden="true" />
                {resumeJourney.isPending ? "Resuming…" : "Resume"}
              </Button>
            )}
            {journey.is_archived && (
              <Button
                disabled={lifecyclePending}
                onClick={() =>
                  restoreJourney.mutate(journey.id, {
                    onSuccess: (restored) =>
                      toast.success(`Journey restored to ${restored.status}`),
                    onError: () => toast.error("Failed to restore"),
                  })
                }
                className="justify-self-start rounded-3xl shadow-sm sm:self-center"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                {restoreJourney.isPending ? "Restoring…" : "Restore"}
              </Button>
            )}
            {(completed ||
              (journey.accepts_progress && !journey.is_milestone_based)) && (
              <Button
                disabled={lifecyclePending || (completed && !canPlanAnotherRun)}
                onClick={completed ? handlePlanAnotherRun : handleLogProgress}
                className={cn(
                  "justify-self-start rounded-3xl border border-(--journey-accent)/40 text-background shadow-sm sm:self-center",
                  completed
                    ? "bg-[color-mix(in_oklab,var(--secondary-accent)_55%,var(--foreground))] hover:bg-[color-mix(in_oklab,var(--secondary-accent)_40%,var(--foreground))]"
                    : "bg-[color-mix(in_oklab,var(--journey-accent)_35%,var(--foreground))] hover:bg-[color-mix(in_oklab,var(--journey-accent)_20%,var(--foreground))]",
                )}
              >
                {completed ? (
                  <>
                    <Repeat2 className="size-4" aria-hidden="true" />
                    {restartJourney.isPending
                      ? "Planning your next run…"
                      : "Plan another run"}
                  </>
                ) : (
                  <>
                    <Plus className="size-4" aria-hidden="true" />
                    Log progress
                  </>
                )}
              </Button>
            )}
          </div>

          {lifecycleError && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {lifecycleError.message}
            </p>
          )}

          <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-(--journey-accent)/20 pt-4 sm:grid-cols-[1fr_1fr_1fr] sm:gap-5">
            <DetailStat
              icon={Flame}
              label="Current streak"
              value={stats ? `${stats.streak.current_streak} days` : "–"}
              note={
                stats
                  ? `Best ${stats.streak.longest_streak} days · ${stats.streak.active_days} active days`
                  : undefined
              }
              iconClass="text-orange-500"
            />
            <DetailStat
              icon={CalendarDays}
              label="Time in motion"
              value={
                planned
                  ? "Not started"
                  : stats
                    ? `${stats.pace.days_elapsed} days`
                    : "–"
              }
              note={planned ? undefined : `Started ${formattedStartDate}`}
              iconClass="text-sky-500"
            />
            {formattedTargetDate && (
              <DetailStat
                icon={Flag}
                label="Target date"
                value={formattedTargetDate}
                iconClass="text-(--journey-accent)"
              />
            )}
          </dl>

          <JourneyRewards
            key={journey.id}
            journeyId={journey.id}
            archived={journey.is_archived}
          />
        </header>

        <JourneyPath
          key={`journey-path-${journey.id}`}
          sectionRef={questlineRef}
          journey={journey}
          logging={logOpen}
          busy={completeMilestone.isPending || lifecyclePending}
          onLogStep={(milestoneId, trigger) => {
            if (journey.is_milestone_based && milestoneId !== undefined) {
              handleCompleteMilestone(milestoneId);
              return;
            }
            logTriggerRef.current = trigger;
            setLogMilestoneId(milestoneId);
            setLogOpen(true);
          }}
        />

        <JourneyActivityCalendar
          key={journey.id}
          journey={journey}
          milestones={milestones}
        />

        <JourneyAchievementTrail journeyId={journey.id} />

        <ConnectedJourneys journeyId={journey.id} runs={runs} />
      </div>

      <ProgressDialog
        open={logOpen}
        onOpenChange={(open) => {
          if (!open) setLogMilestoneId(undefined);
          setLogOpen(open);
        }}
        journey={journey}
        initialMilestoneId={logMilestoneId}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const trigger = logTriggerRef.current;
          const target =
            trigger?.isConnected && !trigger.disabled
              ? trigger
              : questlineRef.current;
          target?.focus({ preventScroll: true });
        }}
      />

      {editor && (
        <JourneyEditor
          key={journey.id}
          journey={journey}
          milestones={milestones}
          currentValue={currentValue}
          initialCheckpoint={editor.checkpointId}
          onClose={() => setEditor(undefined)}
          onRestoreFocus={() => {
            const trigger = editTriggerRef.current?.isConnected
              ? editTriggerRef.current
              : journeyOptionsRef.current;
            trigger?.focus({ preventScroll: true });
          }}
        />
      )}
    </AppShell>
  );
}

function ConnectedJourneys({
  journeyId,
  runs,
}: {
  journeyId: number;
  runs: ReturnType<typeof useConnectedJourneys>;
}) {
  if (!runs.data || runs.data.length < 2) return null;

  const runCardClass =
    "flex min-w-0 items-center gap-3 rounded-2xl border px-3 py-2.5 sm:px-4";

  return (
    <section
      aria-labelledby="connected-journeys-heading"
      className="min-w-0 rounded-3xl border border-border/70 bg-card/80 p-4 shadow-sm md:p-6"
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/10">
          <Repeat2
            aria-hidden="true"
            className="size-4 text-(--journey-accent)"
          />
        </span>
        <div>
          <h2
            id="connected-journeys-heading"
            className="text-base font-bold tracking-tight md:text-lg"
          >
            Return trail
          </h2>
          <p className="text-xs text-muted-foreground">
            Revisit earlier runs and see where each one stands.
          </p>
        </div>
      </div>

      <ol className="grid gap-2.5 sm:grid-cols-2">
        {runs.data.map((run) => {
          const current = run.id === journeyId;
          const RunIcon = resolveJourneyIcon(run.category, run.tracking_method);
          const content = (
            <>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-(--journey-accent)/20 bg-card/80">
                <RunIcon
                  aria-hidden="true"
                  className="size-4 text-(--journey-accent)"
                />
              </span>
              <div className="min-w-0 flex-1">
                <span className="block text-sm font-semibold wrap-anywhere">
                  {run.name}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  {run.run_number != null && (
                    <span className="font-medium tabular-nums">
                      Run {run.run_number}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        run.is_completed
                          ? "bg-status-success"
                          : run.is_active
                            ? "bg-(--journey-accent)"
                            : run.is_paused
                              ? "bg-status-warning"
                              : "bg-muted-foreground",
                      )}
                    />
                    {run.status === "planned" ? (
                      "On deck"
                    ) : (
                      <span className="capitalize">{run.status}</span>
                    )}
                  </span>
                  {current && <span>· You’re here</span>}
                </span>
              </div>
            </>
          );

          return (
            <li key={run.id} className="min-w-0">
              {current ? (
                <div
                  aria-current="page"
                  className={cn(
                    runCardClass,
                    "h-full border-(--journey-accent)/35 bg-(--journey-accent)/10",
                  )}
                >
                  {content}
                </div>
              ) : (
                <Link
                  to="/stride/journeys/$journeyId"
                  params={{ journeyId: String(run.id) }}
                  className={cn(
                    runCardClass,
                    "group h-full border-border/70 bg-card/70 transition-colors hover:border-(--journey-accent)/35 hover:bg-(--journey-accent)/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  )}
                >
                  {content}
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
                  />
                </Link>
              )}
            </li>
          );
        })}
      </ol>

      {runs.isError && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-xs text-destructive">
            The latest runs couldn’t be loaded.
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={runs.isFetching}
            onClick={() => void runs.refetch()}
          >
            Retry
          </Button>
        </div>
      )}
    </section>
  );
}

function DetailStat({
  icon: Icon,
  label,
  value,
  note,
  iconClass,
}: {
  icon: typeof Flame;
  label: string;
  value: string;
  note?: string | undefined;
  iconClass: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Icon
          aria-hidden="true"
          className={cn("size-3.5 shrink-0", iconClass)}
        />
        {label}
      </dt>
      <dd className="mt-1 text-sm font-bold tabular-nums">{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}
