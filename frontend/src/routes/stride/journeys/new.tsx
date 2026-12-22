import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  FileCheck,
  Flag,
  Layers,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";
import {
  JourneyAchievementPicker,
  SelectedAchievements,
} from "@/components/stride/journey-achievement-picker";
import { JourneyCreationPreview } from "@/components/stride/journey-creation-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  formatLocalDate,
  useCreateJourney,
  useReviewJourneyAchievements,
} from "@/hooks/queries/use-stride";
import {
  JOURNEY_CATEGORIES,
  journeyCategoryMetadata,
} from "@/lib/journey-categories";
import {
  SUGGESTED_ACHIEVEMENTS,
  applyPresetSelections,
  resolveSelection,
  toAchievementRequest,
  type AchievementDraft,
  type AchievementSelection,
} from "@/lib/journey-achievements";
import type {
  CountChapterMode,
  CreateTrackingMethod,
  JourneyCategory,
  JourneyCreateRequest,
} from "@/types/stride";

export const Route = createFileRoute("/stride/journeys/new")({
  head: () => ({
    meta: [
      { title: "New journey — Stride" },
      {
        name: "description",
        content: "Create a meaningful new personal journey in Stride.",
      },
    ],
  }),
  component: NewJourneyPage,
});

const JOURNEY_STEPS = [
  { id: "details", label: "Name and description" },
  { id: "category", label: "Choose a category" },
  { id: "measurement", label: "Target and measurement" },
  { id: "logging", label: "Set up progress logging" },
  { id: "achievements", label: "Choose your achievements" },
  { id: "preview", label: "Review your journey" },
] as const;

function NewJourneyPage() {
  const navigate = useNavigate();
  const createJourney = useCreateJourney();
  const reviewAchievements = useReviewJourneyAchievements();
  const [stepIndex, setStepIndex] = useState(0);
  const step = JOURNEY_STEPS[stepIndex] ?? JOURNEY_STEPS[0];
  const stepNumber = stepIndex + 1;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<JourneyCategory>("health_fitness");
  const selectedCategory = journeyCategoryMetadata[category];
  const [method, setMethod] = useState<CreateTrackingMethod>("quantity");
  const [measurementDrafts, setMeasurementDrafts] = useState({
    quantity: { target: "100", unit: "km", targetDate: "" },
    count: { target: "10", unit: "times", targetDate: "" },
  });
  const { target, unit, targetDate } = measurementDrafts[method];
  const [earliestTargetDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return formatLocalDate(tomorrow);
  });
  const [quickAdds, setQuickAdds] = useState(["2", "3", "5"]);
  const [chapterMode, setChapterMode] = useState<CountChapterMode>("repeating");
  const [chapterBlueprint, setChapterBlueprint] = useState("Session");
  const [chapterDrafts, setChapterDrafts] = useState<Record<number, string>>(
    {},
  );
  const [achievementSelections, setAchievementSelections] = useState<
    Record<CreateTrackingMethod, AchievementSelection[]>
  >(() => ({
    quantity: SUGGESTED_ACHIEVEMENTS.map((presetId) => ({ presetId })),
    count: SUGGESTED_ACHIEVEMENTS.map((presetId) => ({ presetId })),
  }));
  const nextCustomAchievementId = useRef(0);

  const targetValue = Number(target);
  const selections = achievementSelections[method];
  const targetDateValid =
    !targetDate ||
    (/^\d{4}-\d{2}-\d{2}$/.test(targetDate) &&
      targetDate >= earliestTargetDate);
  const chapterCount =
    Number.isSafeInteger(targetValue) && targetValue > 0
      ? Math.min(targetValue, 1000)
      : 0;
  const chapterNames = Array.from({ length: chapterCount }, (_, index) =>
    (chapterDrafts[index] ?? `Chapter ${index + 1}`).trim(),
  );
  const achievementJourney = {
    method,
    target: targetValue,
    unit: unit.trim(),
    hasTargetDate: Boolean(targetDate) && targetDateValid,
    chapterMode,
    ...(method === "count" && chapterMode === "individual" && { chapterNames }),
  };
  const achievementRequests = selections.flatMap((selection) => {
    const draft = resolveSelection(selection, achievementJourney);
    const request = draft && toAchievementRequest(draft, achievementJourney);
    return request ? [request] : [];
  });
  const allAchievementsCanSave =
    achievementRequests.length === selections.length;

  const detailsValid = name.trim().length >= 2;
  const measurementValid =
    targetDateValid &&
    Number.isFinite(targetValue) &&
    targetValue > 0 &&
    unit.trim().length > 0 &&
    (method === "quantity" || Number.isInteger(targetValue));
  const loggingValid =
    method === "quantity"
      ? quickAdds.every((value) => Number(value) > 0)
      : chapterMode === "repeating"
        ? chapterBlueprint.trim().length > 0
        : chapterNames.length === targetValue && chapterNames.every(Boolean);
  const stepIsValid = {
    details: detailsValid,
    category: true,
    measurement: measurementValid,
    logging: loggingValid,
    achievements: true,
    preview:
      detailsValid &&
      measurementValid &&
      loggingValid &&
      allAchievementsCanSave,
  }[step.id];

  const quickAddValues = quickAdds
    .map(Number)
    .filter(
      (value, index, values) => value > 0 && values.indexOf(value) === index,
    );
  const journeyRequest: JourneyCreateRequest = {
    name: name.trim(),
    description: description.trim(),
    category,
    tracking_method: method,
    target_value: targetValue,
    unit: unit.trim(),
    target_date: targetDate || null,
    quick_add_values: method === "quantity" ? quickAddValues : null,
    chapter_mode: method === "count" ? chapterMode : null,
    chapter_names:
      method === "count" && chapterMode === "individual" ? chapterNames : null,
    chapter_blueprint:
      method === "count" && chapterMode === "repeating"
        ? chapterBlueprint.trim()
        : null,
    achievements: achievementRequests,
  };

  const addCustomAchievement = (custom: AchievementDraft) => {
    const customId = nextCustomAchievementId.current++;
    setAchievementSelections((current) => ({
      ...current,
      [method]: [...current[method], { customId, custom }],
    }));
  };

  const removeAchievement = (index: number) => {
    setAchievementSelections((current) => ({
      ...current,
      [method]: current[method].filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const updateAchievement = (index: number, achievement: AchievementDraft) => {
    setAchievementSelections((current) => ({
      ...current,
      [method]: current[method].map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        return "presetId" in item
          ? { presetId: item.presetId, edited: achievement }
          : { ...item, custom: achievement };
      }),
    }));
  };

  const applyAchievementPresets = (ids: ReadonlySet<string>) => {
    setAchievementSelections((current) => ({
      ...current,
      [method]: applyPresetSelections(current[method], ids),
    }));
  };

  const handleMethodChange = (next: CreateTrackingMethod) => {
    setMethod(next);
  };

  const updateMeasurement = (
    method: CreateTrackingMethod,
    patch: Partial<(typeof measurementDrafts)[CreateTrackingMethod]>,
  ) => {
    setMeasurementDrafts((drafts) => ({
      ...drafts,
      [method]: { ...drafts[method], ...patch },
    }));
  };

  const handleSave = () => {
    if (step.id !== "preview" || !stepIsValid || createJourney.isPending)
      return;
    createJourney.mutate(journeyRequest, {
      onSuccess: (created) => {
        toast.success("Journey is on deck");
        void navigate({
          to: "/stride/journeys/$journeyId",
          params: { journeyId: String(created.id) },
        });
      },
      onError: (error) =>
        toast.error(error.message || "Failed to create journey."),
    });
  };

  const handleContinue = () => {
    if (!stepIsValid || step.id === "preview" || reviewAchievements.isPending)
      return;
    const advance = () =>
      setStepIndex((value) => Math.min(value + 1, JOURNEY_STEPS.length - 1));
    if (step.id === "achievements" && allAchievementsCanSave) {
      reviewAchievements.mutate(journeyRequest, {
        onSuccess: advance,
        onError: (error) =>
          toast.error(error.message || "Couldn’t validate the achievements."),
      });
      return;
    }
    advance();
  };

  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-7 pb-12">
        <Link
          to="/stride/journeys"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-5 w-5" /> Back to Journeys
        </Link>
        <section className="mx-auto w-full max-w-3xl">
          <StridePageIntro
            icon={Compass}
            eyebrow={`STEP ${stepNumber} OF ${JOURNEY_STEPS.length}`}
            title="Create a journey"
            description="Choose the destination, how progress works, and what deserves celebration."
          />
        </section>

        <div className="mx-auto w-full max-w-3xl">
          <div
            className="mb-3 flex gap-2"
            role="progressbar"
            aria-label="Journey setup"
            aria-valuemin={1}
            aria-valuenow={stepNumber}
            aria-valuemax={JOURNEY_STEPS.length}
          >
            {JOURNEY_STEPS.map(({ id }, index) => (
              <div
                key={id}
                className={`h-1.5 flex-1 rounded-full ${index <= stepIndex ? "bg-primary" : "bg-border/70"}`}
              />
            ))}
          </div>
          <div
            className="mb-3 flex justify-between px-1 text-xs text-muted-foreground"
            aria-live="polite"
          >
            <span className="font-semibold">{step.label}</span>
            <span>
              {stepNumber}/{JOURNEY_STEPS.length}
            </span>
          </div>

          <div className="overflow-hidden rounded-4xl border border-border/70 bg-card/80 shadow-sm backdrop-blur-sm">
            <div className="p-5 md:p-6">
              {step.id === "details" && (
                <div className="space-y-6">
                  <SectionHeading
                    icon={Target}
                    eyebrow="The destination"
                    title="What are you moving toward?"
                  />
                  <Field
                    label="Journey name"
                    htmlFor="journey-name"
                    categoryStyle
                  >
                    <Input
                      id="journey-name"
                      autoFocus
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Run 1,000 km"
                      className="rounded-2xl bg-background/40"
                    />
                  </Field>
                  <Field
                    label="Description (optional)"
                    htmlFor="journey-description"
                    categoryStyle
                  >
                    <Textarea
                      id="journey-description"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Why does this journey matter?"
                      className="min-h-24 resize-none rounded-2xl bg-background/40"
                    />
                  </Field>
                </div>
              )}

              {step.id === "category" && (
                <div className="space-y-6">
                  <SectionHeading
                    icon={Layers}
                    eyebrow="Life area"
                    title="Which area does this journey support?"
                  />
                  <fieldset>
                    <legend className="mt-1 text-[11px] font-bold uppercase tracking-[0.06em]">
                      Category
                    </legend>
                    <p className="mb-2 text-[10px] text-muted-foreground">
                      Choose the area this journey supports.
                    </p>
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                      {JOURNEY_CATEGORIES.map((value) => {
                        const metadata = journeyCategoryMetadata[value];
                        const Icon = metadata.icon;
                        const selected = value === category;
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setCategory(value)}
                            aria-pressed={selected}
                            title={metadata.description}
                            className={`flex min-h-18 flex-col items-center justify-center gap-2 rounded-3xl border px-2 py-2 text-center text-[12px] font-bold leading-tight transition-all duration-200 ${
                              selected
                                ? `${metadata.borderClass} ${metadata.backgroundClass} ${metadata.iconClass} shadow-sm`
                                : "border-border/70 bg-background/30 text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                            }`}
                          >
                            <Icon className="h-5 w-5" />
                            {metadata.label}
                          </button>
                        );
                      })}
                    </div>
                    <p
                      className={`mt-5 rounded-2xl border px-3 py-1 text-[13px] leading-relaxed ${selectedCategory.backgroundClass} ${selectedCategory.borderClass} ${selectedCategory.iconClass}`}
                    >
                      <span className="font-bold">
                        {selectedCategory.label}:
                      </span>{" "}
                      {selectedCategory.description}
                    </p>
                  </fieldset>
                </div>
              )}

              {step.id === "measurement" && (
                <div className="space-y-6">
                  <SectionHeading
                    icon={Target}
                    eyebrow="Measurement"
                    title="How will progress add up?"
                  />
                  <div className="grid gap-5 sm:grid-cols-2">
                    {(["quantity", "count"] as const).map((value) => (
                      <div
                        key={value}
                        className={`space-y-4 rounded-2xl border p-4 ${method === value ? "border-primary/40 bg-primary/5" : "border-border/70 bg-background/20 text-muted-foreground"}`}
                      >
                        <label className="flex cursor-pointer items-start justify-between gap-3">
                          <span>
                            <span className="block text-[11px] font-bold uppercase tracking-[0.06em]">
                              {value}
                            </span>
                            <span className="mt-1 block text-[11px] leading-4 text-muted-foreground">
                              {value === "quantity"
                                ? "Add flexible measured amounts, such as kilometres, pages, or money."
                                : "Complete one item or action at a time, each worth exactly one count."}
                            </span>
                          </span>
                          <input
                            type="radio"
                            name="tracking-method"
                            value={value}
                            checked={method === value}
                            onChange={() => handleMethodChange(value)}
                            className="mt-0.5 shrink-0 accent-primary"
                          />
                        </label>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field
                            label="Target"
                            htmlFor={`journey-target-${value}`}
                          >
                            <Input
                              id={`journey-target-${value}`}
                              type={value === "count" ? "text" : "number"}
                              inputMode={
                                value === "count" ? "numeric" : "decimal"
                              }
                              min={value === "quantity" ? "0" : undefined}
                              step={value === "quantity" ? "any" : undefined}
                              value={measurementDrafts[value].target}
                              disabled={method !== value}
                              onChange={(event) => {
                                const next = event.target.value;
                                if (value === "quantity" || /^\d*$/.test(next))
                                  updateMeasurement(value, { target: next });
                              }}
                              className="rounded-2xl bg-background/40"
                            />
                          </Field>
                          <Field label="Unit" htmlFor={`journey-unit-${value}`}>
                            <Input
                              id={`journey-unit-${value}`}
                              value={measurementDrafts[value].unit}
                              disabled={method !== value}
                              onChange={(event) =>
                                updateMeasurement(value, {
                                  unit: event.target.value,
                                })
                              }
                              placeholder={
                                value === "count"
                                  ? "books, visits, sessions…"
                                  : "km, pages, kg…"
                              }
                              className="rounded-2xl bg-background/40"
                            />
                          </Field>
                        </div>
                        <Field
                          label="Target date (optional)"
                          htmlFor={`journey-target-date-${value}`}
                        >
                          <Input
                            id={`journey-target-date-${value}`}
                            type="date"
                            min={earliestTargetDate}
                            max="9999-12-31"
                            aria-invalid={method === value && !targetDateValid}
                            aria-describedby={
                              method === value && !targetDateValid
                                ? "journey-target-date-error"
                                : undefined
                            }
                            value={measurementDrafts[value].targetDate}
                            disabled={method !== value}
                            onChange={(event) =>
                              updateMeasurement(value, {
                                targetDate: event.target.value,
                              })
                            }
                            className="w-auto max-w-full rounded-2xl bg-background/40"
                          />
                          {method === value && !targetDateValid && (
                            <p
                              id="journey-target-date-error"
                              className="mt-2 text-xs text-destructive"
                            >
                              Choose a target date after today.
                            </p>
                          )}
                        </Field>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {step.id === "logging" && (
                <div className="space-y-6">
                  <SectionHeading
                    icon={Flag}
                    eyebrow={method === "quantity" ? "Quick adds" : "Chapters"}
                    title={
                      method === "quantity"
                        ? "Save your frequent amounts"
                        : "Name what gets completed"
                    }
                  />
                  {method === "quantity" ? (
                    <div className="space-y-4">
                      <p className="text-xs leading-5 text-muted-foreground">
                        These amounts appear as one-tap options whenever you log
                        progress. Add up to six.
                      </p>
                      <div className="flex flex-wrap gap-4">
                        {quickAdds.map((value, index) => (
                          <div
                            key={index}
                            className="flex items-center gap-1 px-1 rounded-2xl border border-border/70 bg-background/30 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring"
                          >
                            <Input
                              type="number"
                              min="0.01"
                              step="any"
                              aria-label={`Quick-add amount ${index + 1}`}
                              value={value}
                              onChange={(event) =>
                                setQuickAdds((items) =>
                                  items.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? event.target.value
                                      : item,
                                  ),
                                )
                              }
                              inputMode="decimal"
                              className="h-8 w-10 appearance-none border-0 bg-transparent px-1 text-right shadow-none focus-visible:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            />
                            <span className="text-[14px] font-medium text-muted-foreground">
                              {unit}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove quick-add amount ${index + 1}`}
                              onClick={() =>
                                setQuickAdds((items) =>
                                  items.filter(
                                    (_, itemIndex) => itemIndex !== index,
                                  ),
                                )
                              }
                              className="h-6 w-6 rounded-xl text-muted-foreground/60 hover:text-muted-foreground"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                        {quickAdds.length < 6 && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              setQuickAdds((items) => [...items, ""])
                            }
                            className="rounded-2xl"
                          >
                            <Plus className="h-4 w-4" /> Add amount
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div className="grid gap-5 sm:grid-cols-2">
                        <ChoiceCard
                          selected={chapterMode === "repeating"}
                          onClick={() => setChapterMode("repeating")}
                          title="One repeating chapter"
                          description="Use the same title for every completion."
                        />
                        <ChoiceCard
                          selected={chapterMode === "individual"}
                          onClick={() => setChapterMode("individual")}
                          title="Name every chapter"
                          description={`Give all ${Number.isFinite(targetValue) ? targetValue : 0} completions a distinct name.`}
                        />
                      </div>
                      <fieldset className="space-y-3">
                        <legend className="text-[11px] font-bold uppercase tracking-[0.06em]">
                          Chapter titles
                        </legend>
                        {chapterMode === "repeating" ? (
                          <div className="sm:w-1/2 sm:pr-2">
                            <Field
                              label="Repeating chapter"
                              htmlFor="chapter-blueprint"
                            >
                              <Input
                                id="chapter-blueprint"
                                value={chapterBlueprint}
                                onChange={(event) =>
                                  setChapterBlueprint(event.target.value)
                                }
                                placeholder="Training session"
                                className="rounded-2xl bg-background/40"
                              />
                            </Field>
                          </div>
                        ) : (
                          <div className="grid max-h-96 gap-2 overflow-y-auto py-2 pr-5 sm:grid-cols-2">
                            {chapterNames.map((_, index) => (
                              <div
                                key={index}
                                className="flex min-w-0 items-center gap-3"
                              >
                                <span
                                  className="w-8 shrink-0 text-right text-xs text-muted-foreground"
                                  aria-hidden="true"
                                >
                                  {index + 1}.
                                </span>
                                <Input
                                  aria-label={`Chapter ${index + 1} title`}
                                  value={
                                    chapterDrafts[index] ??
                                    `Chapter ${index + 1}`
                                  }
                                  onChange={(event) => {
                                    const title = event.target.value;
                                    setChapterDrafts((drafts) => ({
                                      ...drafts,
                                      [index]: title,
                                    }));
                                  }}
                                  className="rounded-2xl bg-background/40"
                                />
                              </div>
                            ))}
                            {targetValue > 1000 && (
                              <p className="text-xs text-destructive sm:col-span-2">
                                Individual journeys support up to 1,000
                                chapters.
                              </p>
                            )}
                          </div>
                        )}
                      </fieldset>
                    </div>
                  )}
                </div>
              )}

              {step.id === "achievements" && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <SectionHeading
                      icon={Sparkles}
                      eyebrow="Achievements"
                      title="Celebrate the moments that matter"
                    />
                    <JourneyAchievementPicker
                      journey={achievementJourney}
                      selections={selections}
                      onAddCustom={addCustomAchievement}
                      onApplyPresets={applyAchievementPresets}
                    />
                  </div>
                  <SelectedAchievements
                    journey={achievementJourney}
                    selections={selections}
                    onRemove={removeAchievement}
                    onEdit={updateAchievement}
                  />
                </div>
              )}

              {step.id === "preview" && (
                <div className={`space-y-6 ${selectedCategory.accentClass}`}>
                  <SectionHeading
                    icon={FileCheck}
                    eyebrow="Before the first step"
                    title="Your next chapter starts here"
                    journeyAccent
                  />
                  <JourneyCreationPreview
                    journey={journeyRequest}
                    selections={selections}
                  />
                </div>
              )}
              {(step.id === "achievements" || step.id === "preview") &&
                !allAchievementsCanSave && (
                  <p
                    className="mt-4 rounded-xl border border-border/70 bg-muted/40 p-3 text-sm text-muted-foreground"
                    role="status"
                  >
                    Fix any invalid achievement criteria before creating this
                    journey.
                  </p>
                )}
            </div>

            <div className="flex items-center justify-between border-t border-border/60 bg-background/20 px-4 py-3 md:px-5">
              <Button
                variant="ghost"
                disabled={
                  stepIndex === 0 ||
                  createJourney.isPending ||
                  reviewAchievements.isPending
                }
                onClick={() => setStepIndex((value) => Math.max(0, value - 1))}
                className="rounded-2xl"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              {step.id !== "preview" ? (
                <Button
                  disabled={!stepIsValid || reviewAchievements.isPending}
                  onClick={handleContinue}
                  className="rounded-2xl"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  onClick={handleSave}
                  disabled={!stepIsValid || createJourney.isPending}
                  className="rounded-2xl"
                >
                  {createJourney.isPending ? "Creating…" : "Create journey"}
                  <Check className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function SectionHeading({
  icon: Icon,
  eyebrow,
  title,
  journeyAccent = false,
}: {
  icon: typeof Target;
  eyebrow: string;
  title: string;
  journeyAccent?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border ${journeyAccent ? "border-(--journey-accent)/25 bg-(--journey-accent)/10" : "border-violet-500/20 bg-violet-500/10"}`}
      >
        <Icon
          className={`h-4 w-4 ${journeyAccent ? "text-(--journey-accent)" : "text-violet-500"}`}
        />
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          {eyebrow}
        </p>
        <p className="text-sm font-semibold">{title}</p>
      </div>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
  categoryStyle = false,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
  categoryStyle?: boolean;
}) {
  return (
    <div className="space-y-2">
      <label
        htmlFor={htmlFor}
        className={
          categoryStyle
            ? "text-[11px] font-bold uppercase tracking-[0.06em]"
            : "text-xs font-semibold"
        }
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function ChoiceCard({
  selected,
  onClick,
  title,
  description,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  description: string;
}) {
  return (
    <label
      className={`rounded-2xl border p-4 text-left ${selected ? "border-primary/40 bg-primary/5" : "border-border/70"}`}
    >
      <span className="flex items-start justify-between gap-3">
        <span>
          <span className="block text-[11px] font-bold uppercase tracking-[0.06em]">
            {title}
          </span>
          <span className="mt-1 block text-[10px] leading-4 text-muted-foreground">
            {description}
          </span>
        </span>
        <input
          type="radio"
          name="chapter-mode"
          checked={selected}
          onChange={onClick}
          className="mt-0.5 shrink-0 accent-primary"
        />
      </span>
    </label>
  );
}
