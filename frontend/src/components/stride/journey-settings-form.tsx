import { Flag, Map, Plus, Target, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  JOURNEY_CATEGORIES,
  journeyCategoryMetadata,
} from "@/lib/journey-categories";
import { cn } from "@/lib/utils";
import type {
  JourneyCategory,
  JourneyResponse,
  JourneyUpdateRequest,
  MilestoneResponse,
} from "@/types/stride";

const fieldClass = "rounded-2xl bg-background/40";
const setupPanel =
  "space-y-4 rounded-3xl border border-border/70 bg-background/25 p-4";

export function JourneySettingsForm({
  journey,
  milestones,
  currentValue,
  hasHistory,
  pending,
  onSave,
  onAppendChapter,
}: {
  journey: JourneyResponse;
  milestones: MilestoneResponse[] | undefined;
  currentValue: number;
  hasHistory: boolean;
  pending: boolean;
  onSave: (payload: JourneyUpdateRequest, affectsHistory: boolean) => void;
  onAppendChapter: (name: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(journey.name);
  const [description, setDescription] = useState(journey.description);
  const [category, setCategory] = useState(journey.category);
  const [target, setTarget] = useState(String(journey.target_value));
  const [unit, setUnit] = useState(journey.unit ?? "");
  const [deadline, setDeadline] = useState(journey.target_date ?? "");
  const [blueprint, setBlueprint] = useState(journey.chapter_blueprint ?? "");
  const [chapterTitles, setChapterTitles] = useState<Record<number, string>>(
    {},
  );
  const [quickAdds, setQuickAdds] = useState(
    journey.quick_add_values.map(String),
  );
  const [formError, setFormError] = useState("");
  const [nextChapter, setNextChapter] = useState("");

  const individual = journey.chapter_mode === "individual";
  const repeating = journey.chapter_mode === "repeating";
  const targetFixed = individual || journey.is_milestone_based;
  const wholeTarget = journey.is_count_based || journey.is_milestone_based;
  const categoryMeta = journeyCategoryMetadata[category];
  const targetValue = Number(target);
  const changedChapters = (milestones ?? []).flatMap((chapter) => {
    const title = chapterTitles[chapter.id]?.trim();
    return title !== undefined && title !== chapter.name
      ? [{ chapter, title }]
      : [];
  });
  const changedAmounts =
    quickAdds.length !== journey.quick_add_values.length ||
    quickAdds.some(
      (amount, index) => Number(amount) !== journey.quick_add_values[index],
    );

  const payload: JourneyUpdateRequest = {};
  if (name.trim() !== journey.name.trim()) payload.name = name.trim();
  if (description.trim() !== journey.description.trim())
    payload.description = description.trim();
  if (category !== journey.category) payload.category = category;
  if (!targetFixed && targetValue !== journey.target_value)
    payload.target_value = targetValue;
  if (unit.trim() !== (journey.unit ?? "").trim()) {
    if (unit.trim()) payload.unit = unit.trim();
    else payload.clear_unit = true;
  }
  if (deadline !== (journey.target_date ?? "")) {
    if (deadline) payload.target_date = deadline;
    else payload.clear_target_date = true;
  }
  if (repeating && blueprint.trim() !== journey.chapter_blueprint) {
    payload.chapter_blueprint = blueprint.trim();
  }
  if (journey.is_quantity_based && changedAmounts)
    payload.quick_add_values = quickAdds.map(Number);
  if (changedChapters.length) {
    payload.chapter_titles = Object.fromEntries(
      changedChapters.map(({ chapter, title }) => [chapter.id, title]),
    );
  }
  const affectsHistory =
    payload.target_value !== undefined ||
    payload.unit !== undefined ||
    Boolean(payload.clear_unit) ||
    payload.target_date !== undefined ||
    Boolean(payload.clear_target_date) ||
    payload.chapter_blueprint !== undefined;

  return (
    <form
      className="flex h-full min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || Object.keys(payload).length === 0) return;
        setFormError("");
        if (
          !name.trim() ||
          (repeating && !blueprint.trim()) ||
          changedChapters.some(({ title }) => !title)
        ) {
          setFormError("Give the journey and each chapter a title.");
          return;
        }
        if (
          (journey.is_quantity_based || journey.is_duration_based) &&
          !unit.trim()
        ) {
          setFormError("Give your progress a unit of measurement.");
          return;
        }
        if (payload.target_date && payload.target_date <= journey.start_date) {
          setFormError("Set the finish date after the starting day.");
          return;
        }
        if (
          typeof payload.target_value === "number" &&
          (journey.is_count_based || journey.is_quantity_based) &&
          payload.target_value < currentValue
        ) {
          setFormError(
            "The target is below recorded progress. Remove or correct logs first.",
          );
          return;
        }
        onSave(payload, affectsHistory);
      }}
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
        <fieldset disabled={pending} className={setupPanel}>
          <SettingsHeading icon={Map} title="Give the journey its direction" />
          <SettingsField
            label="Journey name"
            htmlFor="edit-journey-name"
            uppercase
          >
            <Input
              id="edit-journey-name"
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={fieldClass}
            />
          </SettingsField>
          <SettingsField
            label="Description (optional)"
            htmlFor="edit-journey-description"
            uppercase
          >
            <Textarea
              id="edit-journey-description"
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={cn("min-h-20 resize-y", fieldClass)}
            />
          </SettingsField>
          <SettingsField
            label="Life area"
            htmlFor="edit-journey-category"
            uppercase
          >
            <Select
              value={category}
              onValueChange={(value: JourneyCategory) => setCategory(value)}
              disabled={pending}
            >
              <SelectTrigger
                id="edit-journey-category"
                className={cn("w-full sm:w-auto", fieldClass)}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-2xl">
                {JOURNEY_CATEGORIES.map((value) => {
                  const {
                    icon: Icon,
                    label,
                    iconClass,
                  } = journeyCategoryMetadata[value];
                  return (
                    <SelectItem
                      key={value}
                      value={value}
                      className="rounded-xl text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <Icon
                          className={cn("size-4", iconClass)}
                          aria-hidden="true"
                        />
                        {label}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {categoryMeta.description}
            </p>
          </SettingsField>
        </fieldset>

        <fieldset disabled={pending} className={setupPanel}>
          <SettingsHeading
            icon={Target}
            title="Set the course and finish line"
          />
          <p className="text-xs text-muted-foreground">
            Tracking by {journey.tracking_method}.
            {individual && " Each named chapter counts toward the finish."}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <SettingsField label="Target amount" htmlFor="edit-journey-target">
              <Input
                id="edit-journey-target"
                required
                type="number"
                min={wholeTarget ? 1 : Number.MIN_VALUE}
                step={wholeTarget ? "1" : "any"}
                readOnly={targetFixed}
                value={targetFixed ? journey.target_value : target}
                onChange={(e) => setTarget(e.target.value)}
                className={fieldClass}
              />
            </SettingsField>
            <SettingsField label="Unit of progress" htmlFor="edit-journey-unit">
              <Input
                id="edit-journey-unit"
                readOnly={hasHistory}
                maxLength={100}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className={fieldClass}
              />
            </SettingsField>
            <SettingsField
              label="Target date (optional)"
              htmlFor="edit-journey-finish"
            >
              <Input
                id="edit-journey-finish"
                type="date"
                max="9999-12-31"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className={cn(fieldClass, "dark:scheme-dark")}
              />
            </SettingsField>
          </div>
        </fieldset>

        {(journey.is_quantity_based ||
          repeating ||
          individual ||
          journey.is_milestone_based) && (
          <fieldset disabled={pending} className={setupPanel}>
            <SettingsHeading
              icon={Flag}
              title={
                journey.is_quantity_based
                  ? "Keep your quick adds close"
                  : "Name the steps along the way"
              }
            />
            {journey.is_quantity_based ? (
              <>
                <p className="text-xs text-muted-foreground">
                  Save up to six amounts for one-tap logging.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {quickAdds.map((amount, index) => (
                    <div
                      key={index}
                      className="flex items-center gap-1 rounded-2xl border border-border/70 bg-background/40 px-1"
                    >
                      <Input
                        aria-label={`Quick-add amount ${index + 1}`}
                        required
                        type="number"
                        min={Number.MIN_VALUE}
                        step="any"
                        value={amount}
                        onChange={(e) =>
                          setQuickAdds(
                            quickAdds.map((item, itemIndex) =>
                              itemIndex === index ? e.target.value : item,
                            ),
                          )
                        }
                        className="h-8 w-20 border-0 bg-transparent shadow-none"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove quick-add amount ${index + 1}`}
                        className="size-8 rounded-xl"
                        onClick={() =>
                          setQuickAdds(
                            quickAdds.filter(
                              (_, itemIndex) => itemIndex !== index,
                            ),
                          )
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                  {quickAdds.length < 6 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-2xl"
                      onClick={() => setQuickAdds([...quickAdds, ""])}
                    >
                      <Plus className="size-4" /> Add amount
                    </Button>
                  )}
                </div>
              </>
            ) : repeating ? (
              <SettingsField
                label="Repeating chapter"
                htmlFor="edit-journey-blueprint"
              >
                <Input
                  id="edit-journey-blueprint"
                  readOnly={hasHistory}
                  required
                  maxLength={200}
                  value={blueprint}
                  onChange={(e) => setBlueprint(e.target.value)}
                  className={fieldClass}
                />
              </SettingsField>
            ) : milestones?.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {milestones.map((chapter, index) => (
                  <SettingsField
                    key={chapter.id}
                    label={`Chapter ${index + 1}`}
                    htmlFor={`edit-chapter-${chapter.id}`}
                  >
                    <Input
                      id={`edit-chapter-${chapter.id}`}
                      readOnly={chapter.is_completed}
                      required
                      maxLength={200}
                      value={chapterTitles[chapter.id] ?? chapter.name}
                      onChange={(e) =>
                        setChapterTitles({
                          ...chapterTitles,
                          [chapter.id]: e.target.value,
                        })
                      }
                      className={fieldClass}
                    />
                  </SettingsField>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {milestones
                  ? "There are no named chapters on this route."
                  : "Chapter titles are currently unavailable."}
              </p>
            )}
            {individual && milestones && (
              <SettingsField
                label="Append a chapter"
                htmlFor="append-journey-chapter"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="append-journey-chapter"
                    maxLength={200}
                    value={nextChapter}
                    onChange={(event) => setNextChapter(event.target.value)}
                    className={cn(fieldClass, "min-w-36 flex-1")}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!nextChapter.trim()}
                    onClick={async () => {
                      if (await onAppendChapter(nextChapter.trim()))
                        setNextChapter("");
                    }}
                  >
                    <Plus aria-hidden="true" className="size-4" /> Add chapter
                  </Button>
                </div>
              </SettingsField>
            )}
          </fieldset>
        )}
        {formError && (
          <p className="text-xs text-destructive" role="alert">
            {formError}
          </p>
        )}
      </div>
      <div className="flex shrink-0 justify-end border-t border-(--journey-accent)/20 bg-(--journey-accent)/5 px-4 py-3 sm:px-5">
        <Button
          type="submit"
          className="rounded-2xl border border-(--journey-accent)/40 bg-[color-mix(in_oklab,var(--journey-accent)_35%,var(--foreground))] text-background hover:bg-[color-mix(in_oklab,var(--journey-accent)_20%,var(--foreground))]"
          disabled={pending || !Object.keys(payload).length}
        >
          {pending ? "Saving route…" : "Save journey plan"}
        </Button>
      </div>
    </form>
  );
}

function SettingsHeading({
  icon: Icon,
  title,
}: {
  icon: typeof Target;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-(--journey-accent)/25 bg-(--journey-accent)/10">
        <Icon aria-hidden="true" className="size-4 text-(--journey-accent)" />
      </span>
      <h3 className="text-sm font-semibold">{title}</h3>
    </div>
  );
}

function SettingsField({
  children,
  label,
  htmlFor,
  uppercase,
}: {
  children: ReactNode;
  label: string;
  htmlFor: string;
  uppercase?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label
        htmlFor={htmlFor}
        className={
          uppercase
            ? "text-[11px] font-bold uppercase tracking-[0.06em]"
            : "text-xs font-semibold"
        }
      >
        {label}
      </Label>
      {children}
    </div>
  );
}
