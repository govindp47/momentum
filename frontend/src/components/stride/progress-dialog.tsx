import { Activity, Check, ListChecks, Zap } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import {
  useJourneyMilestones,
  useJourneyStats,
  useJourneys,
  useLogProgress,
  type LogProgressSubmission,
} from "@/hooks/queries/use-stride";
import type { JourneyResponse, ProgressCreateRequest } from "@/types/stride";

const progressButtonClass =
  "rounded-3xl border border-(--journey-accent)/40 bg-[color-mix(in_oklab,var(--journey-accent)_35%,var(--foreground))] text-background hover:bg-[color-mix(in_oklab,var(--journey-accent)_20%,var(--foreground))]";
const progressLabelClass = "text-[11px] font-bold uppercase tracking-[0.06em]";

interface ProgressDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  journey?: JourneyResponse;
  initialMilestoneId?: number | undefined;
  onCloseAutoFocus?: (event: Event) => void;
}

export function ProgressDialog(props: ProgressDialogProps) {
  return props.journey ? (
    <ProgressFormDialog key={props.journey.id} {...props} />
  ) : (
    <JourneyPickerProgressDialog {...props} />
  );
}

function JourneyPickerProgressDialog(props: ProgressDialogProps) {
  const { data } = useJourneys();
  return <ProgressFormDialog {...props} journeys={data} />;
}

function ProgressFormDialog({
  open,
  onOpenChange,
  journey,
  initialMilestoneId,
  onCloseAutoFocus,
  journeys,
}: ProgressDialogProps & { journeys?: JourneyResponse[] | undefined }) {
  const journeyId = journey?.id;
  const logProgress = useLogProgress();
  const eligibleJourneys = (journey ? [journey] : (journeys ?? [])).filter(
    (candidate) => candidate.is_active && !candidate.is_milestone_based,
  );
  const [selectedId, setSelectedId] = useState("");
  const [amount, setAmount] = useState("1");
  const [milestoneId, setMilestoneId] = useState("");
  const [note, setNote] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const submission = useRef<{
    request: LogProgressSubmission;
    message: string;
    journeyName: string;
  } | null>(null);
  const submitting = useRef(false);

  const selectedJourney = journey
    ? eligibleJourneys[0]
    : eligibleJourneys.find((candidate) => String(candidate.id) === selectedId);
  const selectedJourneyId = selectedJourney?.id ?? 0;
  const { data: stats } = useJourneyStats(selectedJourneyId);
  const { data: milestones } = useJourneyMilestones(
    selectedJourney?.chapter_mode === "individual"
      ? selectedJourney.id
      : undefined,
  );
  const pendingMilestones = useMemo(
    () => milestones?.filter((milestone) => milestone.is_pending) ?? [],
    [milestones],
  );

  useEffect(() => {
    if (!open || submission.current) return;
    const initialJourney = journeyId
      ? eligibleJourneys.find((journey) => journey.id === journeyId)
      : eligibleJourneys[0];
    const initialId = initialJourney?.id ?? journeyId;
    setSelectedId(initialId ? String(initialId) : "");
    setAmount(String(initialJourney?.quick_add_values[0] ?? 1));
    setMilestoneId(initialMilestoneId ? String(initialMilestoneId) : "");
    setNote("");
    setConfirmation("");
    // Reset only on opening; queries may update while editing or retrying.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, journeyId, initialMilestoneId]);

  const firstEligibleId = eligibleJourneys[0]?.id;
  useEffect(() => {
    if (open && !selectedId && firstEligibleId) {
      setSelectedId(String(journeyId ?? firstEligibleId));
    }
  }, [open, selectedId, journeyId, firstEligibleId]);

  const defaultAmount =
    selectedJourney?.tracking_method === "quantity"
      ? String(selectedJourney.quick_add_values[0] ?? 1)
      : "1";

  useEffect(() => {
    setAmount(defaultAmount);
    setMilestoneId(
      initialMilestoneId && selectedId === String(journeyId)
        ? String(initialMilestoneId)
        : "",
    );
  }, [selectedId, defaultAmount, initialMilestoneId, journeyId]);

  useEffect(() => {
    if (!milestoneId && pendingMilestones[0]) {
      setMilestoneId(String(pendingMilestones[0].id));
    }
  }, [milestoneId, pendingMilestones]);

  useEffect(() => {
    if (!open || !confirmation) return;
    const timer = window.setTimeout(() => onOpenChange(false), 900);
    return () => window.clearTimeout(timer);
  }, [open, confirmation, onOpenChange]);

  const submit = (entry: NonNullable<typeof submission.current>) => {
    if (submitting.current) return;
    submitting.current = true;
    logProgress.mutate(entry.request, {
      onSuccess: () => {
        submission.current = null;
        setConfirmation(entry.message);
        toast.success(`Progress added to ${entry.journeyName}`);
      },
      onSettled: () => {
        submitting.current = false;
      },
    });
  };

  const handleSubmit = () => {
    if (!selectedJourney || submitting.current) return;
    const value =
      selectedJourney.tracking_method === "count" ? 1 : Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("Enter a progress amount greater than zero.");
      return;
    }
    if (selectedJourney.is_duration_based && !Number.isSafeInteger(value)) {
      toast.error("Enter a duration in whole seconds.");
      return;
    }
    if (
      selectedJourney.chapter_mode === "individual" &&
      !pendingMilestones.some(
        (milestone) => String(milestone.id) === milestoneId,
      )
    ) {
      toast.error("Choose the chapter you completed.");
      return;
    }

    const payload: ProgressCreateRequest = {
      ...(selectedJourney.is_duration_based
        ? { duration_seconds: value }
        : { value }),
      note: note.trim() || null,
      milestone_id:
        selectedJourney.chapter_mode === "individual"
          ? Number(milestoneId)
          : null,
    };
    const previous = submission.current;
    if (
      previous?.request.journeyId === selectedJourney.id &&
      JSON.stringify(previous.request.payload) === JSON.stringify(payload)
    ) {
      submit(previous);
      return;
    }

    const chapterName =
      pendingMilestones.find(
        (milestone) => String(milestone.id) === milestoneId,
      )?.name ??
      selectedJourney.chapter_blueprint ??
      "Chapter";
    const unit = selectedJourney.is_duration_based
      ? " seconds"
      : selectedJourney.unit
        ? ` ${selectedJourney.unit}`
        : "";
    const entry = {
      request: {
        journeyId: selectedJourney.id,
        payload,
        operationId: crypto.randomUUID(),
      },
      journeyName: selectedJourney.name,
      message:
        selectedJourney.tracking_method === "count"
          ? `${chapterName} completed.`
          : `Your journey moved forward by ${value}${unit}.`,
    };
    submission.current = entry;
    submit(entry);
  };

  const completed = stats?.progress.current_value ?? 0;
  const category =
    selectedJourney && journeyCategoryMetadata[selectedJourney.category];
  const JourneyIcon = category?.icon ?? Activity;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next || !submitting.current) onOpenChange(next);
      }}
    >
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className={cn(
          "flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-3 overflow-hidden rounded-4xl border-border/70 bg-card shadow-lg sm:max-w-lg sm:rounded-4xl [--journey-accent:var(--primary)]",
          category?.accentClass,
          journey &&
            "rounded-3xl border-(--journey-accent)/25 p-4 sm:rounded-3xl sm:p-5 [&>button:last-child]:top-6 [&>button:last-child]:right-6 [&>button:last-child]:grid [&>button:last-child]:size-8 [&>button:last-child]:place-items-center [&>button:last-child]:rounded-xl",
        )}
      >
        {confirmation ? (
          <div className="flex min-h-64 flex-col items-center justify-center text-center">
            <div className="flex size-16 items-center justify-center rounded-full bg-(--journey-accent)/10 text-(--journey-accent)">
              <Check size={28} />
            </div>
            <DialogTitle className="mt-4 text-base font-bold tracking-tight">
              Progress recorded
            </DialogTitle>
            <DialogDescription className="mt-2 text-xs leading-relaxed">
              {confirmation}
            </DialogDescription>
          </div>
        ) : logProgress.isError ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-base font-bold tracking-tight">
                Log progress
              </DialogTitle>
              <DialogDescription className="text-xs leading-relaxed">
                {submission.current?.journeyName}
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-destructive" role="alert">
              {logProgress.error.message || "Failed to log progress."}
            </p>
            <DialogFooter className="gap-2">
              <Button
                variant="outline"
                className="rounded-3xl"
                onClick={() => logProgress.reset()}
              >
                Edit entry
              </Button>
              <Button
                className={progressButtonClass}
                onClick={() => {
                  if (submission.current) submit(submission.current);
                }}
              >
                Retry
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader
              className={cn(
                "relative isolate shrink-0 overflow-hidden rounded-2xl border border-(--journey-accent)/20 bg-(--journey-accent)/5 p-4 text-left",
                journey &&
                  "min-h-18 justify-center space-y-1 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_24%,var(--card)),var(--card)_85%)] py-3 pr-8 pl-16",
              )}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--journey-accent)_1px,transparent_1px),linear-gradient(to_bottom,var(--journey-accent)_1px,transparent_1px)] bg-size-[20px_20px] opacity-10 mask-[linear-gradient(to_left,black,transparent)]"
              />
              <div className="flex items-center gap-2 pr-5">
                <span
                  className={cn(
                    journey &&
                      "absolute left-3.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/10",
                  )}
                >
                  <JourneyIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-(--journey-accent)"
                  />
                </span>
                <DialogTitle className="text-base font-bold tracking-tight">
                  Log progress
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs leading-relaxed wrap-anywhere">
                {journey?.name ??
                  selectedJourney?.name ??
                  "Choose a journey and record your next step."}
              </DialogDescription>
            </DialogHeader>

            <form
              id="log-progress-form"
              className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-1 [scrollbar-gutter:stable]"
              onSubmit={(event) => {
                event.preventDefault();
                handleSubmit();
              }}
            >
              <fieldset
                disabled={logProgress.isPending}
                className="min-w-0 space-y-3"
              >
                {!journey && (
                  <div>
                    <label
                      htmlFor="progress-journey"
                      className={cn(progressLabelClass, "mb-1.5 block")}
                    >
                      Journey
                    </label>
                    <Select
                      value={selectedId}
                      onValueChange={setSelectedId}
                      disabled={logProgress.isPending}
                    >
                      <SelectTrigger
                        id="progress-journey"
                        className="h-9 w-full rounded-2xl border-border/70 bg-background/50 text-xs"
                      >
                        <SelectValue placeholder="Select a journey…" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60 rounded-3xl border-border/70 bg-card/95 p-1">
                        {eligibleJourneys.map((journey) => (
                          <SelectItem
                            className="rounded-2xl border border-border/60 bg-card/60 py-2 text-xs focus:bg-accent/60"
                            key={journey.id}
                            value={String(journey.id)}
                          >
                            {journey.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {!selectedJourney ? (
                  <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                    {journey
                      ? "This journey can’t accept progress right now."
                      : "There are no active journeys available for logging here."}
                  </div>
                ) : selectedJourney.is_quantity_based ||
                  selectedJourney.is_duration_based ? (
                  <>
                    <div
                      className={cn(
                        "overflow-hidden rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/5 p-4",
                        journey && "bg-background/55",
                      )}
                    >
                      <label
                        htmlFor="progress-amount"
                        className={progressLabelClass}
                      >
                        {selectedJourney.is_duration_based
                          ? "Duration"
                          : "Amount"}
                      </label>
                      <div className="mt-2 flex items-end gap-2">
                        <input
                          id="progress-amount"
                          value={amount}
                          onChange={(event) => setAmount(event.target.value)}
                          inputMode={
                            selectedJourney.is_duration_based
                              ? "numeric"
                              : "decimal"
                          }
                          className={cn(
                            "min-w-0 flex-1 rounded-md bg-transparent text-4xl font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                            journey && "tabular-nums",
                          )}
                        />
                        <span className="mb-2 max-w-[40%] truncate text-sm text-muted-foreground">
                          {selectedJourney.is_duration_based
                            ? "seconds"
                            : selectedJourney.unit}
                        </span>
                      </div>
                    </div>
                    {selectedJourney.is_quantity_based &&
                      selectedJourney.quick_add_values.length > 0 && (
                        <div
                          role="group"
                          aria-label="Quick adds"
                          className={cn(
                            "flex flex-wrap gap-2",
                            journey &&
                              "items-center rounded-2xl border border-border/70 bg-(--journey-accent)/5 px-3 py-2.5",
                          )}
                        >
                          {journey && (
                            <span className="flex basis-full items-center gap-1.5 text-xs font-semibold">
                              <Zap
                                className="size-3.5 text-(--journey-accent)"
                                aria-hidden="true"
                              />{" "}
                              Quick adds
                            </span>
                          )}
                          {selectedJourney.quick_add_values.map((value) => (
                            <Button
                              key={value}
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setAmount(String(value))}
                              aria-pressed={Number(amount) === value}
                              className={cn(
                                "h-8 rounded-2xl border-border/70 text-xs",
                                journey && "max-w-full whitespace-normal",
                                Number(amount) === value &&
                                  "border-(--journey-accent)/40 bg-(--journey-accent)/10",
                              )}
                            >
                              +{value} {selectedJourney.unit}
                            </Button>
                          ))}
                        </div>
                      )}
                  </>
                ) : selectedJourney.chapter_mode === "individual" ? (
                  <div className="space-y-2">
                    <label
                      htmlFor="progress-chapter"
                      className={progressLabelClass}
                    >
                      Completed chapter
                    </label>
                    <Select
                      value={milestoneId}
                      onValueChange={setMilestoneId}
                      disabled={logProgress.isPending}
                    >
                      <SelectTrigger
                        id="progress-chapter"
                        className="h-9 rounded-2xl border-border/70 bg-background/50 text-xs"
                      >
                        <SelectValue placeholder="Choose a chapter…" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60 rounded-3xl border-border/70 bg-card/95 p-1">
                        {pendingMilestones.map((milestone) => (
                          <SelectItem
                            className="rounded-2xl border border-border/60 bg-card/60 py-2 text-xs focus:bg-accent/60"
                            key={milestone.id}
                            value={String(milestone.id)}
                          >
                            {milestone.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      {completed} of {selectedJourney.target_value}{" "}
                      {selectedJourney.unit} completed
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/5 p-4">
                    <div className="flex items-center gap-3">
                      <ListChecks className="size-5 shrink-0 text-(--journey-accent)" />
                      <div>
                        <p className="text-sm font-semibold">
                          {selectedJourney.chapter_blueprint}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {journey ? "Round" : "Complete count"} {completed + 1}{" "}
                          of {selectedJourney.target_value}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <label
                  className={cn(progressLabelClass, "block")}
                  htmlFor="progress-note"
                >
                  Note (optional)
                </label>
                <Textarea
                  id="progress-note"
                  aria-label="Progress note"
                  maxLength={2000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={
                    journey
                      ? "What stood out this time?"
                      : "Add a note (optional)"
                  }
                  className="min-h-16 resize-none rounded-xl border-border/70 bg-background/50 text-sm"
                />
              </fieldset>
            </form>
            <DialogFooter
              className={cn(
                "shrink-0 gap-2 sm:gap-2",
                journey && "border-t border-border/70 pt-3 sm:space-x-0",
              )}
            >
              <Button
                type="button"
                variant="outline"
                className="rounded-3xl"
                disabled={logProgress.isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                className={progressButtonClass}
                form="log-progress-form"
                type="submit"
                disabled={
                  logProgress.isPending ||
                  !selectedJourney ||
                  (selectedJourney.chapter_mode === "individual" &&
                    pendingMilestones.length === 0)
                }
              >
                <Activity size={17} />
                {logProgress.isPending ? "Recording…" : "Record progress"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
