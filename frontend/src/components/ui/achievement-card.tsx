import {
  BadgeCheck,
  LockKeyhole,
  RefreshCw,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { AppIcon } from "@/components/ui/app-icon";
import { MomentsAmount } from "@/components/ui/moments-amount";
import { MOMENTS_THEME } from "@/lib/moments-theme";
import {
  forwardRef,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { FacetedStone } from "@/components/ui/faceted-stone";
import type { AchievementCriteria } from "@/lib/journey-achievement-criteria";
import {
  achievementIconForCriteria,
  type AchievementPreset,
} from "@/lib/journey-achievements";
import { STONES, type StoneId } from "@/lib/stones";
import { cn } from "@/lib/utils";
import type { AchievementStone } from "@/types/stride";

/** Shared achievement designs: the original picker card and its portrait variant. */

const stoneText = {
  lodestar: "text-amber-700 dark:text-amber-300",
  crucible: "text-violet-700 dark:text-violet-300",
  verdure: "text-emerald-700 dark:text-emerald-300",
  tidemark: "text-sky-700 dark:text-sky-300",
  emberwake: "text-orange-700 dark:text-orange-300",
  concord: "text-pink-700 dark:text-pink-300",
} satisfies Record<AchievementStone, string>;

export const ACHIEVEMENT_MINI_CARD_WIDTH = 39;

/** A compact achievement card that can act as a hover or dialog trigger. */
export const AchievementMiniCard = forwardRef<
  HTMLButtonElement,
  Omit<ComponentProps<"button">, "children" | "title"> & {
    title: string;
    stone: StoneId;
    icon: LucideIcon;
  }
>(({ title, stone, icon, className, style, ...props }, ref) => {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={`View ${title}`}
      className={cn(
        "group relative block h-14 shrink-0 cursor-pointer rounded-[5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      style={{ width: ACHIEVEMENT_MINI_CARD_WIDTH, ...style }}
      {...props}
    >
      <AchievementMiniCardFace stone={stone} icon={icon} interactive />
    </button>
  );
});
AchievementMiniCard.displayName = "AchievementMiniCard";

export function AchievementTallyCard({ scale }: { scale: number }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative h-14 shrink-0"
      style={{ width: ACHIEVEMENT_MINI_CARD_WIDTH, zoom: scale }}
    >
      <AchievementMiniCardFace stone="emberwake" icon={Trophy} />
    </div>
  );
}

function AchievementMiniCardFace({
  stone,
  icon: Icon,
  interactive = false,
}: {
  stone: StoneId;
  icon: LucideIcon;
  interactive?: boolean;
}) {
  const { theme } = STONES[stone];

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 isolate grid place-items-center rounded-[5px] border bg-card shadow-sm",
        interactive &&
          "group-hover:shadow-[0_0_14px_var(--tw-shadow-color)] group-focus-visible:shadow-[0_0_14px_var(--tw-shadow-color)] motion-safe:transition-[translate,box-shadow] motion-safe:duration-200 motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-visible:-translate-y-1",
        "not-dark:border-current/50 not-dark:[&>span]:border-current/40",
        stoneText[stone],
        theme.border,
        theme.glow,
      )}
    >
      <span
        className={cn(
          "absolute inset-[3px] -z-10 rounded-[3px] border not-dark:bg-current/15",
          theme.background,
          theme.border,
        )}
      />
      <span
        className={cn(
          "absolute top-[7px] left-[7px] size-1 rotate-45 border",
          theme.border,
        )}
      />
      <span
        className={cn(
          "absolute right-[7px] bottom-[7px] size-1 rotate-45 border",
          theme.border,
        )}
      />
      <FacetedStone
        stone={stone}
        icon={Icon}
        size="compact"
        className="not-dark:brightness-90"
      />
    </div>
  );
}

export function AchievementPickerCard({
  title,
  description,
  requirement,
  preset,
  criteria,
  stone,
  action,
}: {
  title: string;
  description?: string | undefined;
  requirement?: string | undefined;
  preset?: AchievementPreset | undefined;
  criteria: AchievementCriteria;
  stone: AchievementStone;
  action?: ReactNode;
}) {
  const [flipped, setFlipped] = useState(false);
  const descriptionId = useId();
  const Emblem = achievementIconForCriteria(criteria.kind, preset);
  const { theme } = STONES[stone];
  const ink = stoneText[stone];
  const percent =
    "measure" in criteria && criteria.measure === "percent"
      ? criteria.value
      : criteria.kind === "ahead_of_schedule"
        ? criteria.percent
        : undefined;

  const faceClass =
    "relative col-start-1 row-start-1 min-h-0 min-w-0 backface-hidden";
  const toggleDescription = () => setFlipped((current) => !current);

  return (
    <article
      className={`relative isolate h-32 min-w-0 overflow-hidden rounded-4xl border p-3 shadow-md backdrop-blur-sm ${theme.background} ${theme.border} ${theme.glow}`}
    >
      <button
        type="button"
        aria-label={`${flipped ? "Hide" : "Show"} description for ${title}`}
        aria-expanded={flipped}
        aria-controls={descriptionId}
        onClick={toggleDescription}
        className="absolute inset-0 z-10 cursor-pointer rounded-4xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
      />
      <div
        className={`absolute inset-0 z-0 bg-gradient-to-br opacity-[0.06] ${theme.gradient}`}
        aria-hidden
      />
      <div
        className={`absolute -right-10 top-1/2 z-0 h-28 w-28 -translate-y-1/2 rounded-full blur-2xl ${theme.inner}`}
        aria-hidden
      />
      <div
        className={`absolute -bottom-10 -right-6 z-0 h-24 w-24 rotate-12 rounded-[2rem] blur-md ${theme.facet}`}
        aria-hidden
      />
      {percent === undefined ? (
        <Emblem
          aria-hidden
          className={`pointer-events-none absolute -bottom-7 -right-5 z-10 h-28 w-28 rotate-[-12deg] ${theme.icon} opacity-[0.25]`}
        />
      ) : (
        <div
          aria-hidden
          className={`pointer-events-none absolute -bottom-7 -right-5 z-10 grid h-36 w-36 rotate-[-12deg] place-items-center ${theme.icon} opacity-[0.25]`}
        >
          <div
            className="absolute inset-0 rounded-full rotate-[245deg] mask-[radial-gradient(transparent_63%,black_64%)]"
            style={{
              backgroundImage: `conic-gradient(currentColor ${percent}%, transparent 0)`,
            }}
          />
          <span className="text-2xl font-black tabular-nums">{percent}%</span>
        </div>
      )}
      <div
        className={`pointer-events-none relative z-20 grid h-full grid-rows-[minmax(0,1fr)] transform-3d transition-transform duration-300 ease-in-out motion-reduce:transition-none ${flipped ? "rotate-y-180" : ""}`}
      >
        <div
          className={`${faceClass} grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2`}
          aria-hidden={flipped}
          inert={flipped}
        >
          <div className="min-w-0 space-y-3 pt-3">
            <p
              className="line-clamp-2 text-[11px] font-extrabold uppercase tracking-[0.08em] [overflow-wrap:anywhere] text-muted-foreground"
              title={title}
            >
              {title}
            </p>
            {requirement && (
              <p
                className={`line-clamp-2 text-[11px] font-bold [overflow-wrap:anywhere] ${ink}`}
                title={requirement}
              >
                {requirement}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end self-stretch">
            <div className="flex h-9 w-8 justify-end">
              <FacetedStone
                stone={stone}
                icon={Emblem}
                size="small"
                className="origin-top-right scale-65"
                title={stone}
              />
            </div>
            {action && (
              <div className="pointer-events-auto mt-auto flex flex-col gap-0.5">
                {action}
              </div>
            )}
          </div>
        </div>
        <div
          id={descriptionId}
          className={`${faceClass} pt-3 rotate-y-180`}
          aria-hidden={!flipped}
          inert={!flipped}
        >
          <p
            onClick={toggleDescription}
            className="pointer-events-auto h-full cursor-pointer overflow-y-auto whitespace-pre-wrap text-[12px] font-medium leading-snug [overflow-wrap:anywhere]"
          >
            {description || "No description added."}
          </p>
        </div>
      </div>
    </article>
  );
}

interface AchievementCardProps {
  title: string;
  description: string;
  stone: StoneId;
  icon: LucideIcon;
  earned: boolean;
  earnedAt?: string | null | undefined;
  journey?: ReactNode;
  /** null means the award is loading or unavailable; never display a guessed amount. */
  moments: number | null;
  onRetryMoments?: (() => void) | undefined;
}

export function AchievementCard(props: AchievementCardProps) {
  return <AchievementPortrait {...props} flippable />;
}

/** The portrait's front face, with its earned date in the footer and no flip controls. */
export function AchievementHoverCard(
  props: Omit<AchievementCardProps, "journey">,
) {
  return <AchievementPortrait {...props} flippable={false} />;
}

function AchievementPortrait({
  title,
  description,
  stone,
  icon: Emblem,
  earned,
  earnedAt,
  journey,
  moments,
  onRetryMoments,
  flippable,
}: AchievementCardProps & { flippable: boolean }) {
  const [flipped, setFlipped] = useState(false);
  const descriptionId = useId();
  const { theme } = STONES[stone];
  const ink = stoneText[stone];
  const Status = earned ? BadgeCheck : LockKeyhole;
  const toggleDescription = () => setFlipped((current) => !current);
  const faceClass = cn(
    "relative col-start-1 row-start-1 flex min-h-0 min-w-0 flex-col backface-hidden",
    !earned &&
      "opacity-65 saturate-50 group-hover:opacity-90 group-focus-within:opacity-100",
  );

  return (
    <article
      className={cn(
        "group relative isolate aspect-[3/4] min-h-56 w-full max-w-48 min-w-0 rounded-4xl border-2 bg-card shadow-md transition-[opacity,box-shadow] duration-200 perspective-[1200px] hover:shadow-lg motion-reduce:transition-none",
        earned ? `${ink} border-current/45 ${theme.glow}` : "border-border/70",
      )}
    >
      {flippable && (
        <button
          type="button"
          aria-label={`${flipped ? "Hide" : "Show"} description for ${title}`}
          aria-expanded={flipped}
          aria-controls={descriptionId}
          onClick={toggleDescription}
          className="absolute inset-0 z-10 cursor-pointer rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        />
      )}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]",
          !earned && "opacity-65 saturate-50",
        )}
      >
        <div className={cn("absolute inset-0 opacity-80", theme.background)} />
        <div
          className={cn(
            "absolute inset-0 bg-gradient-to-br opacity-[0.2] dark:opacity-[0.09]",
            theme.gradient,
          )}
        />
        <div
          className={cn(
            "absolute top-8 left-1/2 size-40 -translate-x-1/2 rounded-full bg-gradient-to-br opacity-80 blur-2xl",
            theme.gradient,
          )}
        />
        <div
          className={cn(
            "absolute inset-x-0 top-0 h-2/3 bg-[linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] bg-size-[18px_18px] opacity-[0.04] mask-[linear-gradient(black,transparent)]",
            ink,
          )}
        />
        <div className="absolute inset-0 bg-[linear-gradient(165deg,transparent_15%,var(--card)_92%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(125deg,transparent_30%,color-mix(in_oklab,var(--foreground)_4%,transparent)_48%,transparent_66%)]" />
        <Emblem
          className={cn(
            "absolute -bottom-6 -right-6 size-32 -rotate-36 opacity-[0.1]",
            ink,
          )}
        />
        <svg
          className={cn(
            "absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)] opacity-75",
            ink,
          )}
          viewBox="0 0 240 340"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M18 1H222L239 18V322L222 339H18L1 322V18Z"
            stroke="currentColor"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M28 6H70M170 6H212M28 334H70M170 334H212"
            stroke="currentColor"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div
          className={cn(
            "absolute inset-x-8 top-0 h-0.5 bg-gradient-to-r opacity-95",
            theme.gradient,
          )}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-4 top-4 z-20 flex h-7 items-center justify-between gap-2">
        <div
          className={cn(
            "flex h-7 min-w-0 items-center gap-1.5 text-[11px]",
            MOMENTS_THEME.foreground,
          )}
        >
          {moments !== null ? (
            <MomentsAmount
              amount={moments}
              aria-label={`${moments.toLocaleString()} Moments ${!flippable && !earned ? "available" : "earned"}`}
            />
          ) : (
            <>
              <AppIcon name="moments" className="size-3.5" />
              {onRetryMoments ? (
                <button
                  type="button"
                  aria-label={`Retry loading Moments for ${title}`}
                  onClick={onRetryMoments}
                  className="pointer-events-auto grid size-7 cursor-pointer place-items-center rounded-lg hover:bg-amber-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RefreshCw aria-hidden className="size-3.5" />
                </button>
              ) : (
                <span
                  role="status"
                  aria-label="Loading Moments earned"
                  className="h-3 w-6 animate-pulse rounded bg-current/15 motion-reduce:animate-none"
                />
              )}
            </>
          )}
        </div>
        <span
          role="img"
          aria-label={earned ? "Earned" : "Locked"}
          className={cn(
            "grid size-4 place-items-center",
            earned
              ? "text-emerald-700 dark:text-emerald-300"
              : "text-muted-foreground",
          )}
        >
          <Status aria-hidden className="size-4" />
        </span>
      </div>

      <div
        className={cn(
          "pointer-events-none relative z-20 grid h-full grid-rows-[minmax(0,1fr)] p-4 transform-3d transition-transform duration-500 ease-in-out motion-reduce:transition-none",
          flipped && "rotate-y-180",
        )}
      >
        <div className={faceClass} aria-hidden={flipped} inert={flipped}>
          <div aria-hidden className="h-4 shrink-0" />
          <div
            aria-hidden
            className="relative my-2 flex min-h-12 flex-1 items-center justify-center"
          >
            <div
              className={cn(
                "absolute size-14 rotate-45 rounded-2xl border-2",
                theme.border,
              )}
            />
            <div
              className={cn(
                "absolute size-24 rounded-full border border-dashed",
                theme.border,
              )}
            />

            <FacetedStone
              stone={stone}
              icon={Emblem}
              size="small"
              className="scale-80"
              active={earned}
            />
          </div>
          <div
            aria-hidden
            className={cn(
              "mb-2 flex shrink-0 items-center justify-center gap-1.5",
              ink,
            )}
          >
            <span className="h-px w-6 bg-current opacity-25" />
            <span className="size-1 rotate-45 bg-current opacity-70" />
            <span className="h-px w-6 bg-current opacity-25" />
          </div>
          <h2
            className="line-clamp-2 shrink-0 text-center text-[13px] font-black uppercase leading-snug tracking-[0.05em] text-foreground [overflow-wrap:anywhere]"
            title={title}
          >
            {title}
          </h2>
          <p className="mt-1 line-clamp-2 min-h-6 shrink-0 text-center text-[11px] font-semibold leading-3 text-muted-foreground [overflow-wrap:anywhere]">
            {description}
          </p>
          <div
            className={cn(
              "relative z-20 mt-3 flex min-h-8 shrink-0 items-center justify-center gap-1.5 border-t pt-1 text-center text-[10px] font-semibold text-muted-foreground [overflow-wrap:anywhere] [&_a]:pointer-events-auto [&_a]:rounded [&_a]:underline-offset-4 [&_a]:hover:text-foreground [&_a]:hover:underline [&_a]:focus-visible:outline-none [&_a]:focus-visible:ring-2 [&_a]:focus-visible:ring-ring",
              theme.border,
            )}
          >
            {flippable ? (
              <>
                {journey && <Target aria-hidden className="size-3 shrink-0" />}
                <div className="min-w-0 line-clamp-2">{journey}</div>
              </>
            ) : earned && earnedAt ? (
              <time
                dateTime={earnedAt}
                className={cn("text-[11px] tabular-nums", ink)}
              >
                {format(parseISO(earnedAt), "MMM d, yyyy")}
              </time>
            ) : null}
          </div>
        </div>
        {flippable && (
          <div
            id={descriptionId}
            className={cn(faceClass, "rotate-y-180")}
            aria-hidden={!flipped}
            inert={!flipped}
          >
            <div aria-hidden className="h-7 shrink-0" />
            <div
              role="region"
              aria-label={`${title} description`}
              tabIndex={flipped ? 0 : -1}
              className="pointer-events-auto relative z-20 my-5 flex min-h-0 flex-1 cursor-pointer flex-col overflow-y-auto overscroll-contain rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={toggleDescription}
            >
              <p className="my-auto shrink-0 whitespace-pre-wrap text-center text-sm font-medium leading-relaxed [overflow-wrap:anywhere]">
                {description || "No description added."}
              </p>
            </div>
            <div
              className={cn(
                "flex min-h-8 shrink-0 items-center justify-center border-t pt-1 text-center text-[11px] font-semibold tabular-nums",
                theme.border,
                ink,
              )}
            >
              {earned && earnedAt && (
                <time dateTime={earnedAt}>
                  {format(parseISO(earnedAt), "MMM d, yyyy")}
                </time>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
