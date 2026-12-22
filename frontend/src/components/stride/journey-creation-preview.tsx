import {
  CalendarDays,
  Flag,
  Layers,
  Plus,
  Route,
  Target,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useId, type ReactNode } from "react";
import { AchievementPickerCard } from "@/components/ui/achievement-card";
import { Progress } from "@/components/ui/progress";
import { describeCriteria } from "@/lib/journey-achievement-criteria";
import {
  achievementError,
  achievementPresets,
  resolveSelection,
  type AchievementSelection,
} from "@/lib/journey-achievements";
import { journeyCategoryMetadata } from "@/lib/journey-categories";
import { cn } from "@/lib/utils";
import type { JourneyCreateRequest } from "@/types/stride";

const numberFormat = new Intl.NumberFormat(undefined, {
  maximumSignificantDigits: 21,
});

function ReviewDate({ value }: { value?: string | null | undefined }) {
  if (!value) return "Not set";
  return (
    <time dateTime={value}>
      {new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}
    </time>
  );
}

function ReviewSection({
  title,
  description,
  icon: Icon,
  summary,
  children,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  summary?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-4 rounded-3xl border border-border/70 bg-card/80 p-4 shadow-sm md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-(--journey-accent)/25 bg-(--journey-accent)/10">
            <Icon aria-hidden className="size-4 text-(--journey-accent)" />
          </span>
          <div className="min-w-0">
            <h3
              id={headingId}
              className="text-base font-bold tracking-tight md:text-lg"
            >
              {title}
            </h3>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        {summary && (
          <p className="rounded-2xl border border-(--journey-accent)/20 bg-(--journey-accent)/5 px-3 py-1.5 text-xs font-semibold tabular-nums">
            {summary}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

function ReviewValue({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Icon
          aria-hidden
          className="size-3.5 shrink-0 text-(--journey-accent)"
        />
        {label}
      </dt>
      <dd className="mt-1 text-sm font-bold tabular-nums wrap-anywhere">
        {children}
      </dd>
    </div>
  );
}

export function JourneyCreationPreview({
  journey,
  selections,
}: {
  journey: JourneyCreateRequest;
  selections: AchievementSelection[];
}) {
  const category = journeyCategoryMetadata[journey.category];
  const CategoryIcon = category.icon;
  const quantity = journey.tracking_method === "quantity";
  const unit = journey.unit ?? "";
  const chapters = journey.chapter_names ?? [];
  const quickAdds = journey.quick_add_values ?? [];
  const measurement = {
    method: journey.tracking_method,
    target: journey.target_value,
    unit,
    hasTargetDate: Boolean(journey.target_date),
    chapterMode: journey.chapter_mode ?? "repeating",
    chapterNames: chapters,
  } as const;

  return (
    <div className={cn("space-y-4 md:space-y-5", category.accentClass)}>
      <header className="relative isolate overflow-hidden rounded-2xl border border-(--journey-accent)/30 bg-card p-5 shadow-sm md:p-7">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_33%,transparent),transparent_68%),linear-gradient(125deg,color-mix(in_oklab,var(--journey-accent)_11%,transparent),transparent_57%)] dark:bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--journey-accent)_28%,transparent),transparent_68%),linear-gradient(125deg,color-mix(in_oklab,var(--journey-accent)_10%,transparent),transparent_57%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 right-0 -z-10 h-full w-2/3 bg-[linear-gradient(to_right,var(--journey-accent)_1px,transparent_1px),linear-gradient(to_bottom,var(--journey-accent)_1px,transparent_1px)] bg-size-[22px_22px] opacity-15 mask-[radial-gradient(ellipse_at_top_right,black,transparent_68%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-8 right-14 -z-10 hidden size-56 rotate-12 items-center justify-center text-(--journey-accent) opacity-25 md:flex"
        >
          <div className="absolute inset-0 rounded-[2.5rem] border border-current/50" />
          <div className="absolute inset-5 rounded-[2rem] border border-current/70" />
          <div className="absolute inset-10 rounded-[1.5rem] border border-current" />
          <CategoryIcon className="size-20" strokeWidth={1.1} />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex max-w-full items-center gap-2 rounded-2xl border border-(--journey-accent)/30 bg-card/75 px-2.5 py-1.5 text-xs font-semibold">
            <CategoryIcon
              aria-hidden
              className="size-4 shrink-0 text-(--journey-accent)"
            />
            {category.label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <span
              aria-hidden
              className="size-1.5 rounded-full bg-(--journey-accent)"
            />
            On deck
          </span>
        </div>
        <h2 className="mt-3.5 max-w-2xl text-3xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-4xl">
          {journey.name}
        </h2>
        {journey.description && (
          <p className="mt-2 max-w-xl text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
            {journey.description}
          </p>
        )}
        <div className="mt-6">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              Progress
            </span>
            <span className="text-2xl font-bold tracking-tight tabular-nums">
              0%
            </span>
            <span className="text-xs wrap-anywhere text-muted-foreground tabular-nums">
              0 / {numberFormat.format(journey.target_value)} {unit}
            </span>
          </div>
          <Progress
            aria-label="Journey progress preview: not started"
            value={0}
            className="mt-2.5 h-2.5 bg-card/75 ring-1 ring-(--journey-accent)/20 [&>div]:bg-(--journey-accent)"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Every journey starts at zero. Your first log leaves the first mark.
          </p>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-(--journey-accent)/20 pt-4 sm:grid-cols-4">
          <ReviewValue label="Tracking method" icon={Layers}>
            {quantity ? "Quantity" : "Count"}
          </ReviewValue>
          <ReviewValue label="Target" icon={Target}>
            {numberFormat.format(journey.target_value)} {unit}
          </ReviewValue>
          <ReviewValue label="Starts" icon={CalendarDays}>
            When you select Start journey
          </ReviewValue>
          <ReviewValue label="Target date" icon={Flag}>
            <ReviewDate value={journey.target_date} />
          </ReviewValue>
        </dl>
      </header>

      <ReviewSection
        title="Questline"
        description={
          quantity
            ? `From your first log to ${numberFormat.format(journey.target_value)} ${unit}, this is the road ahead.`
            : "A chapter-by-chapter map of what comes next."
        }
        icon={Route}
        summary={
          quantity
            ? "Quantity tracking"
            : `${numberFormat.format(journey.target_value)} chapters`
        }
      >
        <div className="rounded-2xl border border-(--journey-accent)/20 bg-[radial-gradient(ellipse_at_50%_0%,color-mix(in_oklab,var(--journey-accent)_14%,var(--card)),var(--card)_75%)] p-4 sm:p-5">
          {quantity ? (
            <div className="space-y-3">
              <h4 className="flex items-center gap-2 text-xs font-semibold">
                <Zap aria-hidden className="size-4 text-(--journey-accent)" />
                Your go-to amounts
              </h4>
              <p className="text-xs text-muted-foreground">
                A familiar stride, ready in one tap when you log progress.
              </p>
              {quickAdds.length > 0 ? (
                <ul
                  aria-label="Frequent amounts"
                  className="flex flex-wrap gap-2"
                >
                  {quickAdds.map((value) => (
                    <li
                      key={value}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-2xl border border-(--journey-accent)/25 bg-card/75 px-3 py-2 text-sm font-semibold wrap-anywhere tabular-nums"
                    >
                      <Plus
                        aria-hidden
                        className="size-3.5 shrink-0 text-(--journey-accent)"
                      />
                      {numberFormat.format(value)} {unit}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Find your own stride. Enter an amount with each log.
                </p>
              )}
            </div>
          ) : journey.chapter_mode === "individual" ? (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold">Chapters on the horizon</h4>
              <ol
                aria-label="Chapter titles"
                tabIndex={chapters.length > 8 ? 0 : undefined}
                className="grid max-h-64 gap-2 overflow-y-auto p-1 sm:grid-cols-2 focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
              >
                {chapters.map((title, index) => (
                  <li
                    key={index}
                    className="flex min-w-0 items-center gap-3 rounded-xl border border-border/60 bg-card/75 p-3"
                  >
                    <span
                      aria-hidden
                      className="grid size-7 shrink-0 place-items-center rounded-full border border-(--journey-accent)/30 bg-(--journey-accent)/10 text-xs font-bold tabular-nums text-(--journey-accent)"
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 text-sm font-medium wrap-anywhere">
                      {title}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-(--journey-accent)/30 bg-card/75">
                <Flag aria-hidden className="size-5 text-(--journey-accent)" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground">
                  A rhythm to return to
                </p>
                <h4 className="mt-1 text-base font-bold wrap-anywhere">
                  {journey.chapter_blueprint}
                </h4>
                <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">
                  One chapter, {numberFormat.format(journey.target_value)}{" "}
                  repetitions. Each completion brings the finish closer.
                </p>
              </div>
            </div>
          )}
        </div>
      </ReviewSection>

      <ReviewSection
        title="Trophy trail"
        description="The flags you’ll plant between here and the finish."
        icon={Trophy}
        summary={`${selections.length} ${selections.length === 1 ? "achievement" : "achievements"} selected`}
      >
        {selections.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 p-6 text-center text-sm text-muted-foreground">
            A clear trail ahead. You haven’t added any achievements.
          </p>
        ) : (
          <div className="@container">
            <ul
              aria-label="Selected achievements"
              className="grid grid-cols-1 gap-4.5 @min-[18rem]:grid-cols-2 @min-[30rem]:grid-cols-3"
            >
              {selections.map((selection) => {
                const achievement = resolveSelection(selection, measurement);
                if (!achievement) return null;
                const error = achievementError(achievement, measurement);
                const preset =
                  "presetId" in selection
                    ? achievementPresets.find(
                        ({ id }) => id === selection.presetId,
                      )
                    : undefined;
                return (
                  <li
                    key={
                      "presetId" in selection
                        ? selection.presetId
                        : `custom-${selection.customId}`
                    }
                    className="flex min-w-0 flex-col gap-2"
                  >
                    <AchievementPickerCard
                      title={achievement.title}
                      description={achievement.description}
                      requirement={
                        error
                          ? undefined
                          : describeCriteria(achievement.criteria, measurement)
                      }
                      preset={preset}
                      criteria={achievement.criteria}
                      stone={achievement.stone}
                    />
                    {error && (
                      <p className="px-2 text-xs text-destructive" role="alert">
                        {error}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </ReviewSection>
    </div>
  );
}
