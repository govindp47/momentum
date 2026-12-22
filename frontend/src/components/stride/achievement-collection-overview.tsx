import {
  Compass,
  InfinityIcon,
  Orbit,
  RefreshCw,
  Sparkles,
  Sprout,
  Waves,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { AchievementTallyCard } from "@/components/ui/achievement-card";
import { AppIcon } from "@/components/ui/app-icon";
import { Button } from "@/components/ui/button";
import { FacetedStone } from "@/components/ui/faceted-stone";
import { MomentsAmount } from "@/components/ui/moments-amount";
import { STONE_IDS, STONES, type StoneId } from "@/lib/stones";
import { cn } from "@/lib/utils";

const stoneEmblems = {
  lodestar: Compass,
  crucible: Sparkles,
  verdure: Sprout,
  tidemark: Waves,
  emberwake: Zap,
  concord: InfinityIcon,
};

const orbit = [
  { x: 50, y: 9, angle: -90 },
  { x: 85.5, y: 29.5, angle: -30 },
  { x: 85.5, y: 70.5, angle: 30 },
  { x: 50, y: 91, angle: 90 },
  { x: 14.5, y: 70.5, angle: 150 },
  { x: 14.5, y: 29.5, angle: 210 },
] as const;

export interface TrophyTally {
  count: number;
  moments: number | null;
  stones: ReadonlyMap<StoneId, number>;
}

export interface TrophyMonth {
  month: string;
  label: string;
  count: number;
  moments: number | null;
}

export function StoneAtlas() {
  const [selected, setSelected] = useState<StoneId>("lodestar");
  const { purpose, theme } = STONES[selected];
  const Power = stoneEmblems[selected];

  return (
    <section
      aria-labelledby="stone-atlas"
      className={cn(
        "relative isolate flex min-w-0 flex-col overflow-hidden rounded-3xl border bg-card shadow-sm",
        theme.border,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 -z-20 bg-linear-to-br opacity-[0.16] dark:opacity-[0.17]",
          theme.gradient,
        )}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_center,transparent_22%,var(--card)_96%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(circle,currentColor_1px,transparent_1.4px)] bg-size-[17px_17px] opacity-10 mask-[radial-gradient(ellipse_at_center,black,transparent_83%)]"
      />
      <h2
        id="stone-atlas"
        className="absolute top-4 left-4 z-10 flex items-center gap-1.5 text-xs font-bold tracking-[0.15em] uppercase sm:top-5 sm:left-5"
      >
        <Orbit aria-hidden="true" className="size-4" /> Sixfold atlas
      </h2>
      <div className="relative mx-auto mt-9 mb-1 aspect-square w-[min(100%,19.5rem)] lg:my-auto">
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-[9%] rounded-full border shadow-[0_0_45px_-20px_var(--tw-shadow-color),inset_0_0_38px_-22px_var(--tw-shadow-color)]",
            theme.border,
            theme.glow,
          )}
        />
        <div
          aria-hidden="true"
          className="absolute inset-[3%] rounded-full border border-dashed border-foreground/15"
        />
        <div
          aria-hidden="true"
          className="absolute inset-[14%] rounded-full border border-foreground/10"
        />
        <div
          aria-hidden="true"
          className="absolute inset-[23%] rotate-45 rounded-[28%] border border-foreground/10"
        />
        {STONE_IDS.map((id, index) => {
          const position = orbit[index]!;
          const stone = STONES[id];
          const isSelected = selected === id;
          return (
            <div key={id}>
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-1/2 left-1/2 h-px w-[41%] origin-left bg-linear-to-r",
                  isSelected
                    ? cn(stone.theme.gradient, "opacity-70")
                    : "from-transparent to-foreground/20",
                )}
                style={{ rotate: `${position.angle}deg` }}
              />
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={stone.purpose}
                onClick={() => setSelected(id)}
                className={cn(
                  "group absolute z-10 grid size-12 -translate-1/2 cursor-pointer place-items-center rounded-full border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:size-14",
                  stone.theme.border,
                  isSelected &&
                    cn(
                      "ring-2 ring-foreground/30 shadow-[0_0_24px_var(--tw-shadow-color)]",
                      stone.theme.glow,
                    ),
                )}
                style={{ left: `${position.x}%`, top: `${position.y}%` }}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-0 rounded-full",
                    stone.theme.background,
                  )}
                />
                <FacetedStone
                  stone={id}
                  icon={stoneEmblems[id]}
                  className={cn(
                    "scale-[0.66] motion-safe:transition-transform group-hover:scale-80 group-focus-visible:scale-80",
                    isSelected && "scale-85",
                  )}
                />
              </button>
            </div>
          );
        })}
        <div
          aria-live="polite"
          className={cn(
            "absolute top-1/2 left-1/2 flex aspect-square w-[43%] -translate-1/2 flex-col items-center justify-center gap-2 rounded-full border bg-card px-3 text-center shadow-lg",
            theme.border,
            theme.glow,
          )}
        >
          <span
            aria-hidden="true"
            className={cn("absolute inset-0 rounded-full", theme.background)}
          />
          <Power
            aria-hidden="true"
            className="relative size-6 sm:size-7"
            strokeWidth={1.45}
          />
          <p className="relative max-w-28 text-xs leading-tight font-semibold sm:text-sm">
            {purpose}
          </p>
        </div>
      </div>
    </section>
  );
}

export function CollectionTally({
  tally,
  compact = false,
  locked = false,
}: {
  tally: TrophyTally;
  compact?: boolean;
  locked?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={
        compact
          ? locked
            ? "Locked trophies"
            : "Trophies in view"
          : "Lifetime collection"
      }
      className={cn(
        compact
          ? "flex flex-wrap items-center gap-x-3 gap-y-1.5"
          : "relative isolate overflow-hidden rounded-3xl border border-amber-500/25 bg-card px-4 py-3 shadow-sm",
      )}
    >
      {!compact && (
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklab,var(--color-amber-500)_17%,transparent),transparent_73%),repeating-linear-gradient(135deg,transparent_0_9px,color-mix(in_oklab,var(--color-amber-500)_5%,transparent)_9px_10px)]"
        />
      )}
      <div
        className={cn(
          "flex items-center tabular-nums",
          compact
            ? "gap-3 text-sm"
            : "justify-evenly gap-2 pb-3 text-[clamp(1.25rem,3.1vw,2.25rem)]",
        )}
      >
        <div
          role="img"
          className="inline-flex items-center gap-2.5 font-extrabold"
          aria-label={`${tally.count} achievements`}
        >
          <AchievementTallyCard scale={compact ? 0.38 : 0.64} />
          <span>{tally.count.toLocaleString()}</span>
        </div>
        {!compact && (
          <span
            aria-hidden="true"
            className="h-7 w-px rotate-15 bg-amber-500/25"
          />
        )}
        {!locked && <TallyMoments total={tally.moments} />}
      </div>
      <div
        className={cn(
          "grid grid-cols-6 tabular-nums",
          compact
            ? "gap-1.5 border-l border-border/75 pl-3"
            : "gap-1.5 rounded-2xl border border-amber-500/15 bg-background/50 p-1.5",
        )}
      >
        {STONE_IDS.map((id) => {
          const count = tally.stones.get(id) ?? 0;
          return (
            <div
              key={id}
              role="img"
              aria-label={`${STONES[id].purpose}, ${count}`}
              className={cn(
                "flex min-w-0 items-center justify-center font-semibold",
                compact
                  ? "gap-0.5 text-[11px]"
                  : "flex-col gap-0.5 rounded-xl px-0.5 py-1 text-xs",
                !compact && count > 0 && STONES[id].theme.background,
                count === 0 && "text-muted-foreground",
              )}
            >
              <FacetedStone
                stone={id}
                icon={stoneEmblems[id]}
                size="compact"
                className={cn(
                  compact ? "-mx-1 -my-1 scale-60" : "scale-90",
                  count === 0 && "opacity-50",
                )}
              />
              {count.toLocaleString()}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TallyMoments({ total }: { total: number | null }) {
  return total === null ? (
    <span
      role="img"
      aria-label="Moments unavailable"
      className="inline-flex items-center gap-1.5 text-muted-foreground"
    >
      <AppIcon name="moments" className="size-[1em]" /> —
    </span>
  ) : (
    <MomentsAmount
      amount={total}
      role="img"
      aria-label={`${total.toLocaleString()} Moments`}
    />
  );
}

export function TrophyChronicle({
  months,
  retry,
}: {
  months: TrophyMonth[];
  retry?: (() => void) | undefined;
}) {
  const busiest = Math.max(1, ...months.map(({ count }) => count));

  return (
    <section
      aria-label="Trophies and Moments over six months"
      className="relative isolate min-w-0 overflow-hidden rounded-3xl border border-violet-500/25 bg-card p-3 shadow-sm sm:px-4"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_bottom_right,color-mix(in_oklab,var(--color-violet-500)_21%,transparent),transparent_74%)]"
      />
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-[0.15em] uppercase">
          <Orbit
            aria-hidden="true"
            className="size-3.5 text-violet-700 dark:text-violet-300"
          />{" "}
          Long arc
        </h2>
        {retry && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-xl"
            aria-label="Retry Moments"
            onClick={retry}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        )}
      </div>
      <ol className="grid grid-cols-3 gap-1.5">
        {months.map(({ month, label, count, moments }, index) => (
          <li
            key={month}
            className={cn(
              "relative isolate min-w-0 rounded-xl border border-violet-500/20 bg-background/55 px-1.5 py-1.5",
              index === months.length - 1 &&
                "border-violet-500/45 bg-violet-500/10",
            )}
          >
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-2 grid size-3.5 place-items-center rounded-full border border-violet-500/25 text-violet-700 dark:text-violet-300"
            >
              <span
                className="absolute -inset-px rounded-full mask-[radial-gradient(transparent_47%,black_51%)]"
                style={{
                  backgroundImage: `conic-gradient(currentColor ${(count / busiest) * 100}%, transparent 0)`,
                }}
              />
              <span className="size-0.5 rotate-45 bg-current" />
            </span>
            <time
              dateTime={month}
              className="block pl-1 text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase"
            >
              {label}
            </time>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px]">
              <div
                role="img"
                className="inline-flex items-center gap-1 font-bold tabular-nums"
                aria-label={`${count} achievements`}
              >
                <AchievementTallyCard scale={0.29} /> {count.toLocaleString()}
              </div>
              <TallyMoments total={moments} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
