import { formatISO } from "date-fns";
import { Flag, Footprints, History, Map, Trash2 } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { JourneyActivityLabel } from "@/components/stride/journey-activity-calendar";
import { JourneySettingsForm } from "@/components/stride/journey-settings-form";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  formatLocalDate,
  useCreateMilestone,
  useDeleteProgressEvent,
  useEditJourneyCheckpoint,
  useJourneyFullHistory,
  useRewindJourneyProgress,
  useUpdateJourney,
} from "@/hooks/queries/use-stride";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn } from "@/lib/utils";
import type {
  JourneyResponse,
  JourneyUpdateRequest,
  MilestoneResponse,
  ProgressEventResponse,
  ProgressUpdateRequest,
} from "@/types/stride";

type Change =
  | { kind: "plan"; payload: JourneyUpdateRequest }
  | {
      kind: "checkpoint";
      event: ProgressEventResponse;
      payload: ProgressUpdateRequest;
    }
  | { kind: "chapter"; name: string }
  | { kind: "delete"; event: ProgressEventResponse }
  | { kind: "rewind"; event: ProgressEventResponse; eventIds: number[] };

const tabClass =
  "h-10 rounded-xl border border-transparent px-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-(--journey-accent)/5 hover:text-foreground data-[state=active]:border-(--journey-accent)/30 data-[state=active]:bg-(--journey-accent)/12 data-[state=active]:text-foreground data-[state=active]:shadow-sm";
const fieldClass = "rounded-2xl bg-background/40";
const offsetSuffix = /(?:Z|[+-]\d\d:\d\d)$/i;

function checkpointTime(occurredAt: string) {
  // Match the rewind order for offset-bearing and legacy naive timestamps.
  return Date.parse(
    offsetSuffix.test(occurredAt) ? occurredAt : `${occurredAt}Z`,
  );
}

function checkpointDate(event: ProgressEventResponse) {
  return new Date(event.occurred_at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function JourneyEditor({
  journey,
  milestones,
  currentValue,
  initialCheckpoint,
  onClose,
  onRestoreFocus,
}: {
  journey: JourneyResponse;
  milestones: MilestoneResponse[] | undefined;
  currentValue: number;
  initialCheckpoint?: number | undefined;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  const history = useJourneyFullHistory(journey.id);
  const update = useUpdateJourney();
  const editCheckpoint = useEditJourneyCheckpoint();
  const addChapter = useCreateMilestone();
  const deleteCheckpoint = useDeleteProgressEvent();
  const rewind = useRewindJourneyProgress();
  const [tab, setTab] = useState(
    initialCheckpoint === undefined ? "plan" : "checkpoints",
  );
  const [selectedId, setSelectedId] = useState(initialCheckpoint);
  const [review, setReview] = useState<Change>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const restoreReviewFocus = useRef<HTMLElement | null>(null);
  const accent = journeyCategoryMetadata[journey.category].accentClass;
  const checkpoints = useMemo(
    () =>
      history.data &&
      [...history.data].sort(
        (a, b) =>
          checkpointTime(b.occurred_at) - checkpointTime(a.occurred_at) ||
          b.id - a.id,
      ),
    [history.data],
  );
  const selectedIndex =
    checkpoints?.findIndex((entry) => entry.id === selectedId) ?? -1;
  const selected = checkpoints?.[selectedIndex];

  function requestReview(change: Change) {
    setError("");
    restoreReviewFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setReview(change);
  }

  async function apply(change: Change) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const params = { journeyId: journey.id };
      if (change.kind === "plan") {
        await update.mutateAsync({ ...params, payload: change.payload });
        toast.success("Journey plan saved");
      } else if (change.kind === "checkpoint") {
        await editCheckpoint.mutateAsync({
          ...params,
          eventId: change.event.id,
          payload: change.payload,
        });
        toast.success("Checkpoint updated");
      } else if (change.kind === "chapter") {
        await addChapter.mutateAsync({
          ...params,
          payload: { name: change.name },
        });
        toast.success("Chapter added");
        return true;
      } else if (change.kind === "delete") {
        await deleteCheckpoint.mutateAsync({
          ...params,
          eventId: change.event.id,
        });
        toast.success("Checkpoint removed");
      } else {
        await rewind.mutateAsync({
          ...params,
          eventId: change.event.id,
          eventIds: change.eventIds,
        });
        toast.success(
          `${change.eventIds.length} ${change.eventIds.length === 1 ? "checkpoint" : "checkpoints"} removed`,
        );
      }
      onClose();
      return true;
    } catch (failure) {
      setReview(undefined);
      setError(
        failure instanceof Error
          ? failure.message
          : "The journey couldn’t be saved. Try again.",
      );
      if (
        failure instanceof ApiError &&
        (failure.status === 409 || failure.status === 404)
      ) {
        void history.refetch();
      }
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !inFlight.current && !review) onClose();
      }}
    >
      <DialogContent
        className={cn(
          "flex h-[min(48rem,calc(100dvh-2rem))] w-[calc(100%-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl border-(--journey-accent)/25 bg-card p-0 sm:rounded-3xl",
          accent,
        )}
        onEscapeKeyDown={(event) => {
          if (saving) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (review || saving) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader className="relative isolate shrink-0 overflow-hidden bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_24%,var(--card)),var(--card)_85%)] border-b border-(--journey-accent)/15 bg-(--journey-accent)/6 p-4 pr-10 text-left sm:p-5 sm:pr-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--journey-accent)_1px,transparent_1px),linear-gradient(to_bottom,var(--journey-accent)_1px,transparent_1px)] bg-size-[20px_20px] opacity-10 mask-[linear-gradient(to_left,black,transparent)]"
          />
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/10">
              <Map
                className="size-5 text-(--journey-accent)"
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0 space-y-1">
              <DialogTitle className="wrap-anywhere">Edit journey</DialogTitle>
              <DialogDescription className="text-xs">
                Redraw the route for {journey.name} or revise a checkpoint on
                the trail.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            setTab(value);
            setError("");
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="shrink-0 px-4 py-3 sm:px-5">
            <TabsList
              aria-label="Edit journey options"
              className="grid h-auto w-full grid-cols-2 gap-1 rounded-2xl border border-(--journey-accent)/20 bg-background/55 p-1 shadow-inner"
            >
              <TabsTrigger value="plan" disabled={saving} className={tabClass}>
                <Flag className="mr-1.5 size-3.5" aria-hidden="true" /> Journey
                plan
              </TabsTrigger>
              <TabsTrigger
                value="checkpoints"
                disabled={saving}
                className={tabClass}
              >
                <History className="mr-1.5 size-3.5" aria-hidden="true" />{" "}
                Checkpoint log
              </TabsTrigger>
            </TabsList>
          </div>
          {error && (
            <p
              role="alert"
              className="mx-4 mt-3 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive sm:mx-5"
            >
              {error}
            </p>
          )}
          {saving && !review && (
            <p
              role="status"
              className="mx-4 mt-3 text-sm text-muted-foreground sm:mx-5"
            >
              Recompiling journey…
            </p>
          )}

          <TabsContent
            forceMount
            value="plan"
            className="m-0 min-h-0 flex-1 data-[state=inactive]:hidden"
          >
            <JourneySettingsForm
              journey={journey}
              milestones={milestones}
              currentValue={currentValue}
              hasHistory={Boolean(checkpoints?.length)}
              pending={saving}
              onAppendChapter={(name) => apply({ kind: "chapter", name })}
              onSave={(payload, changesHistory) => {
                const change: Change = {
                  kind: "plan",
                  payload: { ...payload, confirm_history_impact: false },
                };
                if (changesHistory && checkpoints?.length) {
                  requestReview(change);
                } else {
                  void apply(change);
                }
              }}
            />
          </TabsContent>

          <TabsContent
            forceMount
            value="checkpoints"
            className="m-0 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-1 data-[state=inactive]:hidden sm:px-5"
          >
            <p className="text-xs leading-relaxed text-muted-foreground">
              Choose a checkpoint to edit or delete. Rewinding removes it and
              every later checkpoint.
            </p>
            {checkpoints ? (
              checkpoints.length > 0 ? (
                <div className="grid min-h-0 flex-1 gap-3 grid-rows-[minmax(6rem,1fr)_minmax(0,2fr)] sm:grid-rows-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                  <ul
                    aria-label="Recorded checkpoints"
                    className="min-h-0 overflow-y-auto overscroll-contain rounded-2xl border border-(--journey-accent)/20 bg-background/25 p-2 mb-3"
                  >
                    {checkpoints.map((entry, index) => (
                      <li
                        key={entry.id}
                        className="relative pl-7 pb-2 last:pb-0"
                      >
                        {index > 0 && (
                          <span
                            aria-hidden="true"
                            className="absolute left-2.5 top-0 h-3 w-px bg-(--journey-accent)/30"
                          />
                        )}
                        {index < checkpoints.length - 1 && (
                          <span
                            aria-hidden="true"
                            className="absolute left-2.5 top-8 bottom-0 w-px bg-(--journey-accent)/30"
                          />
                        )}
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute left-0 top-3 grid size-5 place-items-center rounded-full border border-(--journey-accent)/35 bg-card text-(--journey-accent)",
                            entry.id === selectedId &&
                              "bg-(--journey-accent)/20 ring-2 ring-(--journey-accent)/15",
                          )}
                        >
                          <Footprints className="size-3" />
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          aria-pressed={entry.id === selectedId}
                          onClick={() => {
                            setSelectedId(entry.id);
                            setError("");
                          }}
                          className="flex min-h-11 w-full flex-col justify-center rounded-xl border border-transparent px-2.5 py-2 text-left hover:bg-accent/50 aria-pressed:border-(--journey-accent)/25 aria-pressed:bg-(--journey-accent)/10"
                        >
                          <span className="text-xs font-semibold wrap-anywhere">
                            <JourneyActivityLabel
                              event={entry}
                              unit={journey.unit}
                              milestones={milestones}
                            />
                          </span>
                          <time
                            dateTime={entry.occurred_at}
                            className="text-[11px] text-muted-foreground"
                          >
                            {checkpointDate(entry)}
                          </time>
                          {entry.note && (
                            <span className="w-full truncate text-[11px] text-muted-foreground">
                              {entry.note}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {selected ? (
                    <CheckpointForm
                      key={`${selected.id}:${selected.occurred_at}:${selected.note}:${selected.value}:${selected.duration_seconds}`}
                      event={selected}
                      journey={journey}
                      pending={saving}
                      onEdit={(payload) =>
                        requestReview({
                          kind: "checkpoint",
                          event: selected,
                          payload,
                        })
                      }
                      onRemove={() =>
                        requestReview({ kind: "delete", event: selected })
                      }
                      onRewind={() =>
                        requestReview({
                          kind: "rewind",
                          event: selected,
                          eventIds: checkpoints
                            .slice(0, selectedIndex + 1)
                            .map(({ id }) => id),
                        })
                      }
                    />
                  ) : (
                    <p className="rounded-2xl border border-dashed border-(--journey-accent)/25 p-4 text-xs text-muted-foreground">
                      Pick a checkpoint to open its record.
                    </p>
                  )}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-(--journey-accent)/25 p-4 text-xs text-muted-foreground">
                  The trail is still fresh. Your first log will appear here.
                </p>
              )
            ) : history.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p role="alert" className="text-xs text-muted-foreground">
                  Couldn’t load the checkpoint log.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl"
                  disabled={history.isFetching}
                  onClick={() => void history.refetch()}
                >
                  Retry checkpoint log
                </Button>
              </div>
            ) : (
              <Skeleton
                role="status"
                aria-label="Loading checkpoints"
                className="h-32 rounded-2xl"
              />
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>

      <AlertDialog
        open={Boolean(review)}
        onOpenChange={(open) => {
          if (!open && !inFlight.current) setReview(undefined);
        }}
      >
        <AlertDialogContent
          className="w-[calc(100%-2rem)] max-w-md rounded-3xl border-destructive/30 bg-card sm:rounded-3xl"
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreReviewFocus.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {review?.kind === "rewind"
                ? "Rewind the trail?"
                : review?.kind === "delete"
                  ? "Delete this checkpoint?"
                  : review?.kind === "checkpoint"
                    ? "Rewrite this checkpoint?"
                    : "Apply this plan to your trail?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {review?.kind === "rewind"
                ? `This will remove ${review.eventIds.length === 1 ? "the checkpoint" : `${review.eventIds.length} checkpoints starting with the entry`} from ${checkpointDate(review.event)}. Any affected achievements and Moments will be recalculated. This can’t be undone.`
                : review?.kind === "delete"
                  ? `The entry from ${checkpointDate(review.event)} will be deleted. Achievements and Moments will be recalculated.`
                  : review?.kind === "checkpoint"
                    ? `This will replace the recorded entry from ${checkpointDate(review.event)}. Progress and any affected rewards will be recalculated. This can’t be undone.`
                    : "This will change how existing checkpoints count or appear on your journey. Any affected achievements and Moments will be recalculated. This can’t be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving} className="rounded-2xl">
              Back to edits
            </AlertDialogCancel>
            <Button
              type="button"
              disabled={saving || !review}
              variant="destructive"
              className="rounded-2xl"
              onClick={() => {
                if (!review) return;
                void apply(
                  review.kind === "plan"
                    ? {
                        kind: "plan",
                        payload: {
                          ...review.payload,
                          confirm_history_impact: true,
                        },
                      }
                    : review,
                );
              }}
            >
              {saving ? (
                <span role="status">Recompiling journey…</span>
              ) : review?.kind === "rewind" ? (
                "Confirm rewind"
              ) : review?.kind === "delete" ? (
                "Delete checkpoint"
              ) : (
                "Apply changes"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

function CheckpointForm({
  event,
  journey,
  pending,
  onEdit,
  onRemove,
  onRewind,
}: {
  event: ProgressEventResponse;
  journey: JourneyResponse;
  pending: boolean;
  onEdit: (payload: ProgressUpdateRequest) => void;
  onRemove: () => void;
  onRewind: () => void;
}) {
  const id = useId();
  const originalDate = new Date(event.occurred_at);
  const originalTime = `${formatLocalDate(originalDate)}T${originalDate.toTimeString().slice(0, 8)}`;
  const [time, setTime] = useState(originalTime);
  const [note, setNote] = useState(event.note ?? "");
  const [amount, setAmount] = useState(String(event.value ?? ""));
  const [seconds, setSeconds] = useState(String(event.duration_seconds ?? ""));
  const canEditAmount =
    event.event_type === "progress" && journey.is_quantity_based;
  const canEditDuration =
    event.event_type === "progress" && journey.is_duration_based;
  const payload: ProgressUpdateRequest = {};
  const updatedTime = new Date(time);
  const validTime = Number.isFinite(updatedTime.getTime());
  if (
    time !== originalTime &&
    validTime &&
    updatedTime.getTime() !== originalDate.getTime()
  ) {
    payload.occurred_at = offsetSuffix.test(event.occurred_at)
      ? formatISO(updatedTime)
      : time;
  }
  if (note.trim() !== (event.note ?? "").trim()) {
    if (note.trim()) payload.note = note.trim();
    else payload.clear_note = true;
  }
  if (canEditAmount && Number(amount) !== event.value)
    payload.value = Number(amount);
  if (canEditDuration && Number(seconds) !== event.duration_seconds)
    payload.duration_seconds = Number(seconds);

  return (
    <form
      className="flex min-h-0 flex-col overflow-hidden rounded-3xl border border-(--journey-accent)/20 bg-background/25"
      onSubmit={(submit) => {
        submit.preventDefault();
        if (!pending && validTime && Object.keys(payload).length)
          onEdit(payload);
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
        <fieldset disabled={pending} className="space-y-3">
          <legend className="mb-3 text-sm font-semibold">
            Revise this checkpoint
          </legend>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-time`}>Recorded at</Label>
            <Input
              id={`${id}-time`}
              type="datetime-local"
              required
              step="1"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={cn(fieldClass, "dark:scheme-dark")}
            />
          </div>
          {canEditAmount && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-amount`}>
                Amount logged{journey.unit ? ` (${journey.unit})` : ""}
              </Label>
              <Input
                id={`${id}-amount`}
                required
                type="number"
                min={Number.MIN_VALUE}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={fieldClass}
              />
            </div>
          )}
          {canEditDuration && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-seconds`}>Time logged (seconds)</Label>
              <Input
                id={`${id}-seconds`}
                required
                type="number"
                min="1"
                step="1"
                value={seconds}
                onChange={(e) => setSeconds(e.target.value)}
                className={fieldClass}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-note`}>Trail note (optional)</Label>
            <Textarea
              id={`${id}-note`}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={cn("min-h-20 resize-y", fieldClass)}
            />
          </div>
        </fieldset>
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-(--journey-accent)/20 bg-(--journey-accent)/5 p-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={onRemove}
          className="rounded-xl text-destructive"
        >
          <Trash2 className="size-3.5" aria-hidden="true" /> Delete checkpoint
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={onRewind}
          className="rounded-xl text-destructive"
        >
          <Trash2 className="size-3.5" aria-hidden="true" /> Rewind from here
        </Button>
        <Button
          size="sm"
          type="submit"
          className="rounded-2xl border border-(--journey-accent)/40 bg-[color-mix(in_oklab,var(--journey-accent)_35%,var(--foreground))] text-background hover:bg-[color-mix(in_oklab,var(--journey-accent)_20%,var(--foreground))]"
          disabled={pending || !validTime || !Object.keys(payload).length}
        >
          Review edit
        </Button>
      </div>
    </form>
  );
}
