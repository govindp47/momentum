import { useId } from "react";
import { AchievementDropdown } from "@/components/stride/achievement-dropdown";
import { Input } from "@/components/ui/input";
import type {
  AchievementCriteria,
  CriterionKind,
  JourneyMeasurements,
} from "@/lib/journey-achievement-criteria";
import {
  acceptsCriterion,
  criteriaError,
} from "@/lib/journey-achievement-criteria";

type Field =
  | {
      key: string;
      label: string;
      choices: readonly (readonly [string, string])[];
    }
  | {
      key: string;
      label: string;
      numeric: "whole" | "amount";
      min?: number;
      max?: number;
    };

const whole = (key: string, label: string, max?: number, min = 1): Field => ({
  key,
  label,
  numeric: "whole",
  min,
  ...(max !== undefined && { max }),
});
const amount: Field = { key: "value", label: "Goal", numeric: "amount" };
const measure: Field = {
  key: "measure",
  label: "Goal measured as",
  choices: [
    ["amount", "Amount"],
    ["percent", "Percentage of target"],
  ],
};
const period: Field = {
  key: "period",
  label: "Calendar period",
  choices: [
    ["day", "Day"],
    ["week", "Week"],
    ["month", "Month"],
  ],
};
const percent = (key: string, label: string): Field => ({
  key,
  label,
  numeric: "amount",
  max: 100,
});

const definitions = {
  progress: {
    label: "Total progress",
    initial: { kind: "progress", measure: "percent", value: 25 },
    fields: [
      {
        ...measure,
        choices: [
          ["amount", "Amount reached"],
          ["percent", "Percentage of target"],
          ["remaining", "Amount remaining"],
        ],
      },
      amount,
    ],
  },
  single_log: {
    label: "Single entry amount",
    initial: { kind: "single_log", measure: "amount", value: 1 },
    fields: [measure, amount],
  },
  activity: {
    label: "Active days, weeks, or months",
    initial: {
      kind: "activity",
      count: 3,
      period: "day",
      pattern: "consecutive",
    },
    fields: [
      whole("count", "Active periods"),
      period,
      {
        key: "pattern",
        label: "Pattern",
        choices: [
          ["consecutive", "Consecutive"],
          ["distinct", "Distinct (can have gaps)"],
        ],
      },
    ],
  },
  log_count: {
    label: "Progress entries",
    initial: { kind: "log_count", count: 1 },
    fields: [whole("count", "Number of entries")],
  },
  since_start: {
    label: "Progress within days of starting",
    initial: { kind: "since_start", measure: "percent", value: 10, days: 7 },
    fields: [measure, amount, whole("days", "Days from journey start")],
  },
  before_target: {
    label: "Progress by or ahead of the target date",
    initial: {
      kind: "before_target",
      measure: "percent",
      value: 100,
      daysEarly: 0,
    },
    fields: [
      measure,
      amount,
      whole("daysEarly", "Days before target date (0 = on time)", undefined, 0),
    ],
  },
  ahead_of_schedule: {
    label: "Progress ahead of planned pace",
    initial: { kind: "ahead_of_schedule", percent: 50, elapsedPercent: 35 },
    fields: [
      percent("percent", "Progress reached (%)"),
      percent("elapsedPercent", "Before this share of planned time (%)"),
    ],
  },
  on_pace: {
    label: "Stay on pace for the target date",
    initial: { kind: "on_pace", weeks: 4 },
    fields: [whole("weeks", "Consecutive weeks on pace")],
  },
  finish_active_days: {
    label: "Active days in the final stretch",
    initial: { kind: "finish_active_days", days: 3, windowDays: 7 },
    fields: [
      whole("days", "Active days"),
      whole("windowDays", "Days through completion (including finish day)"),
    ],
  },
  finish_streak: {
    label: "Finish on a streak",
    initial: { kind: "finish_streak", days: 3 },
    fields: [whole("days", "Consecutive days at completion")],
  },
  weekly_rhythm: {
    label: "Meet a weekly frequency",
    initial: { kind: "weekly_rhythm", activeDays: 3, weeks: 4 },
    fields: [
      whole("activeDays", "Active days per week", 7),
      whole("weeks", "Consecutive weeks"),
    ],
  },
  anniversary: {
    label: "Journey anniversary",
    initial: { kind: "anniversary", years: 1 },
    fields: [whole("years", "Years after journey start")],
  },
  personal_best: {
    label: "Beat a personal best",
    initial: { kind: "personal_best", improvements: 1 },
    fields: [whole("improvements", "Number of new single-entry records")],
  },
  period_total: {
    label: "Amount within one calendar period",
    initial: { kind: "period_total", value: 3, period: "week" },
    fields: [amount, period],
  },
  comeback: {
    label: "Return after a break",
    initial: { kind: "comeback", inactiveDays: 7 },
    fields: [whole("inactiveDays", "Inactive days before returning")],
  },
  comeback_streak: {
    label: "Build a streak after a break",
    initial: { kind: "comeback_streak", inactiveDays: 7, streakDays: 3 },
    fields: [
      whole("inactiveDays", "Inactive days before returning"),
      whole("streakDays", "Consecutive days after returning"),
    ],
  },
  comeback_activity: {
    label: "Build activity after a break",
    initial: {
      kind: "comeback_activity",
      inactiveDays: 7,
      activeDays: 10,
      windowDays: 30,
    },
    fields: [
      whole("inactiveDays", "Inactive days before returning"),
      whole("activeDays", "Distinct active days"),
      whole("windowDays", "Window days (including the return day)"),
    ],
  },
  chapter: {
    label: "Complete a specific chapter",
    initial: { kind: "chapter", chapter: 1 },
    fields: [whole("chapter", "Chapter")],
  },
  chapter_sequence: {
    label: "Complete chapters in order",
    initial: { kind: "chapter_sequence", firstChapter: 1, lastChapter: 2 },
    fields: [
      whole("firstChapter", "First chapter"),
      whole("lastChapter", "Last chapter"),
    ],
  },
} satisfies {
  [K in CriterionKind]: {
    label: string;
    initial: Extract<AchievementCriteria, { kind: K }>;
    fields: readonly Field[];
  };
};

const criterionGroups = {
  "Progress and records": [
    "progress",
    "single_log",
    "period_total",
    "personal_best",
  ],
  "Timing and completion": [
    "since_start",
    "before_target",
    "ahead_of_schedule",
    "on_pace",
    "finish_active_days",
    "finish_streak",
    "anniversary",
  ],
  "Activity and consistency": ["activity", "log_count", "weekly_rhythm"],
  Comebacks: ["comeback", "comeback_streak", "comeback_activity"],
  Chapters: ["chapter", "chapter_sequence"],
} as const satisfies Record<string, readonly CriterionKind[]>;
const criterionKinds = Object.values(criterionGroups).flat();

export function AchievementCriteriaFields({
  criteria,
  journey,
  onChange,
  fixedKind = false,
  fixedFields = [],
  compact = false,
}: {
  criteria: AchievementCriteria;
  journey: JourneyMeasurements;
  onChange: (criteria: AchievementCriteria) => void;
  fixedKind?: boolean;
  fixedFields?: readonly string[];
  compact?: boolean;
}) {
  const fieldId = useId();
  const template = definitions[criteria.kind];
  const error = criteriaError(criteria, journey);
  const fields: readonly Field[] = template.fields;
  const visibleFields = fields
    .map((field) => {
      if ("choices" in field) {
        return {
          kind: "dropdown" as const,
          field,
          chapter: false,
          options: field.choices,
        };
      }
      const chapter = ["chapter", "firstChapter", "lastChapter"].includes(
        field.key,
      );
      const options =
        chapter && journey.chapterNames?.length
          ? journey.chapterNames.map(
              (name, index) =>
                [String(index + 1), `${index + 1}. ${name}`] as const,
            )
          : undefined;
      return options
        ? { kind: "dropdown" as const, field, chapter, options }
        : { kind: "input" as const, field, chapter };
    })
    .sort(
      (a, b) => Number(b.kind === "dropdown") - Number(a.kind === "dropdown"),
    );
  const values: Record<string, string | number> = criteria;
  const labelClass = compact
    ? "text-[11px] leading-4 font-bold uppercase tracking-[0.06em]"
    : "text-xs leading-4 font-semibold";
  const fieldClass = `flex min-w-0 flex-col items-start gap-1.5 ${labelClass}`;
  const availableGroups = Object.entries(criterionGroups)
    .map(([label, kinds]) => ({
      label,
      options: kinds
        .filter(
          (kind) => kind === criteria.kind || acceptsCriterion(kind, journey),
        )
        .map((kind) => ({ value: kind, label: definitions[kind].label })),
    }))
    .filter((group) => group.options.length > 0);

  return (
    <fieldset className="space-y-3">
      <legend
        className={compact ? `mb-2 ${labelClass}` : "mb-2 text-xs font-bold"}
      >
        Unlock criteria
      </legend>
      <div className={fieldClass}>
        <label htmlFor={`${fieldId}-kind`} className="block">
          Criteria type
        </label>
        <AchievementDropdown
          id={`${fieldId}-kind`}
          className="w-56"
          optionsWidth="16rem"
          disabled={fixedKind}
          value={criteria.kind}
          groups={availableGroups}
          onValueChange={(value) => {
            const next = criterionKinds.find(
              (kind) => kind === value && acceptsCriterion(kind, journey),
            );
            if (next) onChange(definitions[next].initial);
          }}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {visibleFields.map((control) => {
          if (control.kind === "dropdown") {
            const { field, chapter, options } = control;
            return (
              <div key={field.key} className={`${fieldClass} w-44 max-w-full`}>
                <label htmlFor={`${fieldId}-${field.key}`} className="block">
                  {field.label}
                </label>
                <AchievementDropdown
                  id={`${fieldId}-${field.key}`}
                  disabled={fixedFields.includes(field.key)}
                  optionsWidth={chapter ? "14rem" : "12rem"}
                  value={String(values[field.key])}
                  groups={[
                    {
                      options: options.map(([value, label]) => ({
                        value,
                        label,
                      })),
                    },
                  ]}
                  onValueChange={(value) => {
                    if (options.some(([option]) => option === value))
                      onChange({
                        ...criteria,
                        [field.key]: chapter ? Number(value) : value,
                      });
                  }}
                />
              </div>
            );
          }
          const { field, chapter } = control;
          const isPercent =
            field.key === "value" &&
            "measure" in criteria &&
            criteria.measure === "percent";
          const isWhole =
            field.numeric === "whole" ||
            (field.key === "value" && !isPercent && journey.method === "count");
          return (
            <label key={field.key} className={`${fieldClass} w-32 max-w-full`}>
              <span className="block [overflow-wrap:anywhere]">
                {field.key === "value"
                  ? `Goal (${isPercent ? "%" : journey.unit})`
                  : field.label}
              </span>
              <Input
                type="number"
                readOnly={fixedFields.includes(field.key)}
                required
                min={field.min ?? (isWhole ? 1 : 0)}
                max={isPercent ? 100 : chapter ? journey.target : field.max}
                step={isWhole ? 1 : "any"}
                value={Number.isNaN(values[field.key]) ? "" : values[field.key]}
                onChange={(event) =>
                  onChange({
                    ...criteria,
                    [field.key]: event.target.valueAsNumber,
                  })
                }
                className={
                  compact
                    ? "h-8 w-24 max-w-full rounded-xl border-border/70 bg-background/50 text-sm"
                    : "h-8 w-24 max-w-full rounded-xl bg-background/50"
                }
              />
            </label>
          );
        })}
      </div>
      {error && (
        <p className="text-xs text-destructive" role="status">
          {error}
        </p>
      )}
    </fieldset>
  );
}
