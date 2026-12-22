import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  startTransition,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { AchievementDropdown } from "@/components/stride/achievement-dropdown";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AchievementPickerCard } from "@/components/ui/achievement-card";
import { AchievementCriteriaFields } from "@/components/stride/achievement-criteria-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ACHIEVEMENT_CATEGORIES,
  achievementCategories,
  achievementError,
  achievementPresets,
  appliesToJourney,
  resolveSelection,
  type AchievementDraft,
  type AchievementPreset,
  type AchievementSelection,
  type AchievementCategory,
} from "@/lib/journey-achievements";
import {
  criteriaError,
  describeCriteria,
  type AchievementCriteria,
  type JourneyMeasurements,
} from "@/lib/journey-achievement-criteria";
import { STONES } from "@/lib/stones";
import type { AchievementCondition, AchievementStone } from "@/types/stride";

const achievementDialogClass =
  "flex h-[min(35rem,90dvh)] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-4xl border-border/70 bg-card shadow-lg sm:max-w-2xl sm:rounded-4xl";
const achievementDialogTitle = "text-base font-bold tracking-tight";
const achievementDialogDescription = "text-xs leading-relaxed";
const presetBatchSize = 12;
const cardGrid =
  "grid grid-cols-1 gap-4.5 @min-[18rem]:grid-cols-2 @min-[30rem]:grid-cols-3";
const stoneText = {
  lodestar: "text-amber-700 dark:text-amber-300",
  crucible: "text-violet-700 dark:text-violet-300",
  verdure: "text-emerald-700 dark:text-emerald-300",
  tidemark: "text-sky-700 dark:text-sky-300",
  emberwake: "text-orange-700 dark:text-orange-300",
  concord: "text-pink-700 dark:text-pink-300",
} satisfies Record<AchievementStone, string>;

export function SelectedAchievements({
  selections,
  journey,
  onRemove,
  onEdit,
}: {
  selections: AchievementSelection[];
  journey: JourneyMeasurements;
  onRemove: (index: number) => void;
  onEdit: (index: number, achievement: AchievementDraft) => void;
}) {
  if (selections.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-border/70 p-6 text-center text-sm text-muted-foreground">
        Achievements are optional. Add the moments you want to celebrate.
      </p>
    );
  }

  return (
    <div className="@container">
      <ul className={cardGrid}>
        {selections.map((selection, index) => {
          const preset =
            "presetId" in selection
              ? achievementPresets.find(({ id }) => id === selection.presetId)
              : undefined;
          const display = resolveSelection(selection, journey);
          if (!display) return null;
          const error = achievementError(display, journey);
          return (
            <li
              key={
                "presetId" in selection
                  ? selection.presetId
                  : `custom-${selection.customId}`
              }
              className="flex min-w-0 flex-col"
            >
              <AchievementPickerCard
                title={display.title}
                description={display.description}
                requirement={
                  error
                    ? undefined
                    : describeCriteria(display.criteria, journey)
                }
                preset={preset}
                criteria={display.criteria}
                stone={display.stone}
                action={
                  <>
                    {(preset?.editable || "custom" in selection) && (
                      <AchievementFormDialog
                        journey={journey}
                        initial={display}
                        preset={preset}
                        onSave={(achievement) => onEdit(index, achievement)}
                        trigger={
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit ${display.title}`}
                            className="size-6 rounded-xl text-muted-foreground"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        }
                      />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${display.title}`}
                      onClick={() => onRemove(index)}
                      className="size-6 rounded-xl text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                }
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function JourneyAchievementPicker({
  journey,
  selections,
  onAddCustom,
  onApplyPresets,
}: {
  journey: JourneyMeasurements;
  selections: AchievementSelection[];
  onAddCustom: (achievement: AchievementDraft) => void;
  onApplyPresets: (ids: ReadonlySet<string>) => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <DefaultAchievementsDialog
        journey={journey}
        selections={selections}
        onApply={onApplyPresets}
      />
      <AchievementFormDialog
        journey={journey}
        onSave={onAddCustom}
        trigger={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-3xl"
          >
            <Plus className="h-3 w-3" /> Custom achievement
          </Button>
        }
      />
    </div>
  );
}

function DefaultAchievementsDialog({
  journey,
  selections,
  onApply,
}: {
  journey: JourneyMeasurements;
  selections: AchievementSelection[];
  onApply: (ids: ReadonlySet<string>) => void;
}) {
  const [draftIds, setDraftIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const titleRef = useRef<HTMLHeadingElement>(null);
  const pendingApply = useRef<ReadonlySet<string> | null>(null);

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) {
          setDraftIds(
            new Set(
              selections.flatMap((selection) =>
                "presetId" in selection ? [selection.presetId] : [],
              ),
            ),
          );
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-3xl"
        >
          <Plus className="h-3 w-3" /> Default achievements
        </Button>
      </DialogTrigger>
      <DialogContent
        className={`${achievementDialogClass} gap-3 will-change-[opacity] data-[state=open]:zoom-in-100! data-[state=open]:ease-out data-[state=closed]:zoom-out-100! data-[state=closed]:animation-duration-150 data-[state=closed]:ease-in motion-reduce:animate-none`}
        onOpenAutoFocus={(event) => {
          if (!titleRef.current) return;
          event.preventDefault();
          titleRef.current.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={() => {
          const ids = pendingApply.current;
          pendingApply.current = null;
          if (ids) startTransition(() => onApply(ids));
        }}
      >
        <DialogHeader className="shrink-0">
          <DialogTitle
            ref={titleRef}
            tabIndex={-1}
            className={`${achievementDialogTitle} outline-none`}
          >
            Default achievements
          </DialogTitle>
          <DialogDescription className={achievementDialogDescription}>
            Choose the achievements for this {journey.method} journey.
          </DialogDescription>
        </DialogHeader>
        <PresetOptions
          journey={journey}
          selections={selections}
          draftIds={draftIds}
          onPresetChange={(id, selected) => {
            setDraftIds((current) => {
              const next = new Set(current);
              if (selected) next.add(id);
              else next.delete(id);
              return next;
            });
          }}
        />
        <DialogFooter className="shrink-0 gap-2 sm:gap-2">
          <DialogClose asChild>
            <Button type="button" variant="outline" className="rounded-3xl">
              Cancel
            </Button>
          </DialogClose>
          <DialogClose asChild>
            <Button
              type="button"
              className="rounded-3xl"
              onClick={() => {
                pendingApply.current = draftIds;
              }}
            >
              Add achievements
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AchievementFormDialog({
  journey,
  trigger,
  initial,
  preset,
  onSave,
}: {
  journey: JourneyMeasurements;
  trigger: ReactElement;
  initial?: AchievementDraft | undefined;
  preset?: AchievementPreset | undefined;
  onSave: (achievement: AchievementDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={achievementDialogClass}>
        <AchievementForm
          journey={journey}
          initial={initial}
          preset={preset}
          onSave={(achievement) => {
            setOpen(false);
            onSave(achievement);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function PresetOptions({
  journey,
  selections,
  draftIds,
  onPresetChange,
}: {
  journey: JourneyMeasurements;
  selections: AchievementSelection[];
  draftIds: ReadonlySet<string>;
  onPresetChange: (id: string, selected: boolean) => void;
}) {
  const categoryId = useId();
  const [category, setCategory] = useState("all");
  const applicable = achievementPresets.filter((preset) => {
    if (!appliesToJourney(preset, journey)) return false;
    return preset.editable || !criteriaError(preset.criteria, journey);
  });
  const options = applicable.filter(
    (preset) => category === "all" || category === preset.category,
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col items-start gap-1.5">
          <Label htmlFor={categoryId} className={compactLabel}>
            Category
          </Label>
          <AchievementDropdown
            id={categoryId}
            value={category}
            onValueChange={setCategory}
            className="w-[10.5rem]"
            optionsWidth="13rem"
            groups={[
              {
                options: [
                  { value: "all", label: "All categories" },
                  ...achievementCategoryOptions.filter(({ value }) =>
                    applicable.some((preset) => preset.category === value),
                  ),
                ],
              },
            ]}
          />
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {draftIds.size} selected
        </p>
      </div>
      <div
        key={category}
        className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 [scrollbar-gutter:stable]"
      >
        {options.length === 0 && (
          <p className="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">
            No achievements in this category fit your current journey.
          </p>
        )}
        {options.length > 0 && (
          <PresetCards
            options={options}
            journey={journey}
            selections={selections}
            draftIds={draftIds}
            onPresetChange={onPresetChange}
          />
        )}
      </div>
    </div>
  );
}

function PresetCards({
  options,
  journey,
  selections,
  draftIds,
  onPresetChange,
}: {
  options: AchievementPreset[];
  journey: JourneyMeasurements;
  selections: AchievementSelection[];
  draftIds: ReadonlySet<string>;
  onPresetChange: (id: string, selected: boolean) => void;
}) {
  const [visibleCount, setVisibleCount] = useState(presetBatchSize);
  const moreRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const nextFocusIndex = useRef<number | null>(null);
  const hasMore = visibleCount < options.length;

  useEffect(() => {
    const index = nextFocusIndex.current;
    if (index === null) return;
    nextFocusIndex.current = null;
    listRef.current
      ?.querySelectorAll<HTMLInputElement>("input")
      [index]?.focus();
  }, [visibleCount]);

  useEffect(() => {
    const button = moreRef.current;
    if (!button || !hasMore || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || button === document.activeElement) return;
      observer.disconnect();
      startTransition(() => setVisibleCount(visibleCount + presetBatchSize));
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  return (
    <section className="space-y-2" aria-label="Selectable achievements">
      <p className="text-xs font-medium text-muted-foreground">
        {options.length} selectable{" "}
        {options.length === 1 ? "preset" : "presets"}
      </p>
      <ul ref={listRef} className={cardGrid}>
        {options.slice(0, visibleCount).map((preset) => {
          const selection = selections.find(
            (item) => "presetId" in item && item.presetId === preset.id,
          );
          const achievement = resolveSelection(
            selection ?? { presetId: preset.id },
            journey,
          );
          if (!achievement) return null;
          const valid = !achievementError(achievement, journey);
          const selected = draftIds.has(preset.id);
          return (
            <li
              key={preset.id}
              className="flex min-w-0 flex-col [contain-intrinsic-block-size:auto_7rem] [content-visibility:auto]"
            >
              <AchievementPickerCard
                title={achievement.title}
                description={achievement.description}
                requirement={
                  valid
                    ? describeCriteria(achievement.criteria, journey)
                    : "Adjust the criteria after selecting this preset."
                }
                preset={preset}
                criteria={achievement.criteria}
                stone={achievement.stone}
                action={
                  <label className="grid size-7 cursor-pointer place-items-center ">
                    <input
                      type="checkbox"
                      aria-label={`Select ${achievement.title}`}
                      checked={selected}
                      onChange={(event) =>
                        onPresetChange(preset.id, event.target.checked)
                      }
                      className="size-3.5 cursor-[inherit] accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    />
                  </label>
                }
              />
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <Button
          ref={moreRef}
          type="button"
          variant="outline"
          size="sm"
          className="mx-auto flex rounded-2xl"
          onClick={() => {
            nextFocusIndex.current = visibleCount;
            setVisibleCount(visibleCount + presetBatchSize);
          }}
        >
          Show more
        </Button>
      )}
    </section>
  );
}

const achievementCategoryOptions = achievementCategories.map((value) => {
  const { label, stone } = ACHIEVEMENT_CATEGORIES[value];
  const { background, border } = STONES[stone].theme;
  return {
    value,
    label,
    color: stoneText[stone],
    tint: `${background} ${border}`,
  };
});

const compactLabel = "text-[11px] font-bold uppercase tracking-[0.06em]";
const compactInput =
  "mt-1 h-8 rounded-xl border-border/70 bg-background/50 text-sm";

function AchievementForm({
  journey,
  initial,
  preset,
  onSave,
}: {
  journey: JourneyMeasurements;
  initial?: AchievementDraft | undefined;
  preset?: AchievementPreset | undefined;
  onSave: (achievement: AchievementDraft) => void;
}) {
  const nameId = useId();
  const categoryId = useId();
  const descriptionId = useId();
  const [category, setCategory] = useState<AchievementCategory>(
    () =>
      achievementCategories.find(
        (key) => ACHIEVEMENT_CATEGORIES[key].stone === initial?.stone,
      ) ?? "progress",
  );
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [criteria, setCriteria] = useState<AchievementCriteria>(
    initial?.criteria ?? { kind: "progress", measure: "percent", value: 25 },
  );
  const fixedFields =
    preset?.id === "early-finish" || preset?.id === "quick-turnaround"
      ? ["measure", "value"]
      : preset?.id === "finish-strong"
        ? ["windowDays"]
        : preset?.id === "big-day"
          ? ["period"]
          : [];
  const { stone } = ACHIEVEMENT_CATEGORIES[category];
  const achievement = {
    title: title.trim(),
    description: description.trim(),
    criteria,
    stone,
  };
  const valid = !achievementError(achievement, journey);

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSave(achievement);
      }}
    >
      <DialogHeader className="shrink-0">
        <DialogTitle className={achievementDialogTitle}>
          {initial ? "Edit achievement" : "Create a custom achievement"}
        </DialogTitle>
        <DialogDescription className={achievementDialogDescription}>
          Choose what to celebrate and define what unlocks it.
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-1 [scrollbar-gutter:stable]">
        <div className="grid grid-cols-[minmax(0,1fr)_min(10.5rem,50%)] items-start gap-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor={nameId} className={compactLabel}>
              Name
            </Label>
            <Input
              id={nameId}
              autoFocus
              value={title}
              maxLength={100}
              required
              onChange={(event) => setTitle(event.target.value)}
              className={compactInput}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor={categoryId} className={compactLabel}>
              Category
            </Label>
            <AchievementDropdown
              id={categoryId}
              value={category}
              groups={[{ options: achievementCategoryOptions }]}
              onValueChange={(value) => {
                const next = achievementCategories.find(
                  (item) => item === value,
                );
                if (next) setCategory(next);
              }}
              className="mt-1 w-[10.5rem]"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={descriptionId} className={compactLabel}>
            Description (optional)
          </Label>
          <Textarea
            id={descriptionId}
            value={description}
            maxLength={500}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 min-h-16 rounded-xl border-border/70 bg-background/50 text-sm"
          />
        </div>
        <AchievementCriteriaFields
          criteria={criteria}
          journey={journey}
          onChange={setCriteria}
          fixedKind={Boolean(preset)}
          fixedFields={fixedFields}
          compact
        />
      </div>
      <DialogFooter className="shrink-0 gap-2 sm:gap-2">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="rounded-3xl">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!valid} className="rounded-3xl">
          {initial ? "Save changes" : "Create achievement"}
        </Button>
      </DialogFooter>
    </form>
  );
}
