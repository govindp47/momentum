import { Flame, History, Undo2, RotateCcw, Sparkles } from "lucide-react";
import { useState } from "react";
import { useJourneys } from "@/hooks/queries/use-stride";
import { formatMultiplier } from "@/lib/stride-rewards";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import valley from "@/assets/moments/valley.webp";
import sprites from "@/assets/moments/rewards.webp";
import { MomentsAmount } from "@/components/ui/moments-amount";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useMomentsBalance,
  useMomentsHistory,
} from "@/hooks/queries/use-moments";
import type { MomentPostingResponse } from "@/types/moments";
import { MOMENTS_THEME } from "@/lib/moments-theme";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/moments")({
  head: () => ({
    meta: [
      { title: "Moments — Momentum" },
      {
        name: "description",
        content:
          "Explore Stride rewards, progress boosts and your Moments history.",
      },
    ],
  }),
  component: MomentsPage,
});

// Display the current Stride v1 schedule. History uses each posting's saved policy.
const rewards = {
  chapter: {
    title: "Chapter completed",
    action: "Complete a chapter",
    base: 10,
    position: "0% center",
    frame: "border-sky-500/40 text-sky-500 shadow-sky-600/10",
    ink: "text-sky-900 dark:text-sky-200",
  },
  achievement: {
    title: "Achievement earned",
    action: "Earn an achievement",
    base: 100,
    position: "50% center",
    frame: "border-violet-500/40 text-violet-500 shadow-violet-600/10",
    ink: "text-violet-900 dark:text-violet-200",
  },
  journey: {
    title: "Journey completed",
    action: "Finish a journey",
    base: 1000,
    position: "100% center",
    frame: "border-emerald-500/40 text-emerald-500 shadow-emerald-600/10",
    ink: "text-emerald-900 dark:text-emerald-200",
  },
};

const boosts = [
  { progress: "Below 50%", bps: 10000 },
  { progress: "From 50%", bps: 15000 },
  { progress: "At target", bps: 20000 },
];

function RewardArt({
  position,
  className,
}: {
  position: string;
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block shrink-0 bg-size-[300%_100%] bg-no-repeat drop-shadow-md",
        className,
      )}
      style={{
        backgroundImage: `url(${sprites})`,
        backgroundPosition: position,
      }}
    />
  );
}

function EarningGuide() {
  const [boost, setBoost] = useState(20000);
  return (
    <section aria-labelledby="earning-guide" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="earning-guide"
            className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl"
          >
            <Sparkles
              className="size-5 fill-amber-400/30 text-amber-600 dark:text-amber-300"
              aria-hidden="true"
            />{" "}
            Reward preview
          </h2>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Try a journey boost to see how chapter and achievement rewards
            change.
          </p>
        </div>
        <div
          role="group"
          aria-label="Preview journey progress"
          className="grid w-full grid-cols-3 gap-1 rounded-2xl border border-border/70 bg-muted/60 p-1 sm:w-auto"
        >
          {boosts.map(({ progress, bps }) => (
            <button
              key={bps}
              type="button"
              aria-pressed={boost === bps}
              onClick={() => setBoost(bps)}
              className="group flex min-h-12 flex-col items-center justify-center rounded-xl border border-transparent px-1 text-muted-foreground transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-amber-400/70 aria-pressed:bg-amber-100 aria-pressed:text-amber-950 aria-pressed:shadow-sm sm:min-w-24 dark:aria-pressed:bg-amber-500/15 dark:aria-pressed:text-amber-200"
            >
              <span className="flex items-center gap-1 text-sm font-extrabold tabular-nums">
                <Flame
                  className="size-3.5 group-aria-pressed:fill-orange-400 group-aria-pressed:text-orange-600 dark:group-aria-pressed:text-orange-300"
                  aria-hidden="true"
                />
                {formatMultiplier(bps)}
              </span>
              <span className="text-[11px] font-semibold">{progress}</span>
            </button>
          ))}
        </div>
      </div>
      <ul
        aria-live="polite"
        aria-atomic="true"
        className="grid gap-3 sm:grid-cols-3 sm:gap-4"
      >
        {Object.entries(rewards).map(
          ([key, { action, base, position, frame, ink }]) => {
            const multiplier = key === "journey" ? 20000 : boost;
            return (
              <li
                key={key}
                className={cn(
                  "group relative isolate grid grid-cols-[auto_1fr_auto] items-center gap-x-3 overflow-hidden rounded-2xl border bg-card p-3 shadow-sm sm:flex sm:flex-col sm:gap-1 sm:px-2 sm:py-5 sm:text-center",
                  frame,
                )}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_15%_50%,currentColor,transparent_50%)] opacity-20 sm:bg-[radial-gradient(ellipse_at_50%_25%,currentColor,transparent_68%)]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 bg-[radial-gradient(circle,currentColor_1px,transparent_1.4px)] bg-size-[12px_12px] opacity-30 mask-[linear-gradient(120deg,black,transparent_55%)]"
                />
                <div className="relative row-span-2 grid place-items-center sm:mb-2">
                  <span
                    aria-hidden="true"
                    className="absolute hidden size-24 rotate-45 rounded-[28%] border border-current/30 sm:block"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute hidden size-28 rounded-full border border-dashed border-current/40 sm:block"
                  />
                  <RewardArt
                    position={position}
                    className="relative size-12 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:-translate-y-1 motion-safe:group-hover:scale-110 sm:size-21"
                  />
                </div>
                <h3
                  className={cn(
                    "text-sm font-bold tracking-tight sm:text-base",
                    ink,
                  )}
                >
                  {action}
                </h3>
                <p className="col-start-2 row-start-2 text-xs font-medium text-muted-foreground">
                  {base.toLocaleString()} × {multiplier / 10000}
                </p>
                <div
                  key={multiplier}
                  className="row-span-2 row-start-1 col-start-3 motion-safe:animate-fade-up sm:mt-1"
                >
                  <MomentsAmount
                    amount={(base * multiplier) / 10000}
                    signDisplay="exceptZero"
                    className="gap-1 text-base tracking-tight sm:text-2xl"
                  />
                </div>
              </li>
            );
          },
        )}
      </ul>
      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
        <Flame
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 fill-orange-400/25 text-orange-600 dark:text-orange-300"
        />
        <span>
          On count-based journeys, each chapter earns Moments. Finish a journey,
          complete its last chapter and earn an achievement together for{" "}
          <strong className={MOMENTS_THEME.foreground}>2,220 Moments</strong>.
        </span>
      </p>
    </section>
  );
}

function HistoryRow({
  posting,
  journey,
}: {
  posting: MomentPostingResponse;
  journey: string | undefined;
}) {
  const reward = Object.hasOwn(rewards, posting.reason)
    ? rewards[posting.reason as keyof typeof rewards]
    : undefined;
  const reversed = posting.kind === "reversal";
  const Icon = reversed
    ? Undo2
    : posting.kind === "reinstatement"
      ? RotateCcw
      : Sparkles;
  const title = reward?.title ?? posting.reason.replaceAll("_", " ");
  return (
    <li className="relative flex items-center gap-3 px-3 py-3 sm:gap-4 sm:px-5 before:absolute before:left-[31px] before:inset-y-0 before:border-l-2 before:border-dashed before:border-border first:before:top-1/2 last:before:bottom-1/2 sm:before:left-[39px]">
      <span
        className={cn(
          "relative grid size-10 shrink-0 place-items-center rounded-full border border-border/60 bg-card ring-4 ring-card",
          reversed ? "text-destructive" : MOMENTS_THEME.foreground,
        )}
      >
        {reward && posting.kind === "award" ? (
          <RewardArt position={reward.position} className="size-7" />
        ) : (
          <Icon aria-hidden="true" className="size-4.5" />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
        <p className="text-sm font-semibold">
          {reversed
            ? "Reversed · "
            : posting.kind === "reinstatement"
              ? "Restored · "
              : ""}
          {title}
        </p>
        <p className="text-xs text-muted-foreground">
          {journey ?? (
            <span className="capitalize">{posting.source_context}</span>
          )}{" "}
          ·{" "}
          <time dateTime={posting.effective_at}>
            {new Date(posting.effective_at).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </time>
        </p>
      </div>
      <div className="text-right tabular-nums">
        <MomentsAmount
          amount={posting.amount}
          signDisplay="exceptZero"
          className={cn(
            "text-sm sm:text-base",
            reversed && "text-destructive dark:text-destructive",
          )}
        />
        <p className="text-xs text-muted-foreground">
          {posting.base_amount.toLocaleString()} × {posting.boost_bps / 10000}
        </p>
      </div>
    </li>
  );
}

function MomentsPage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-6 pb-12">
        <Balance />
        <EarningGuide />
        <RewardHistory />
      </div>
    </AppShell>
  );
}

function Balance() {
  const balance = useMomentsBalance();
  return (
    <section
      aria-labelledby="moments-balance"
      className="relative isolate flex min-h-48 items-center overflow-hidden rounded-3xl border border-violet-500/30 bg-indigo-950 px-5 py-7 text-white shadow-md sm:min-h-56 sm:px-9 lg:min-h-64"
    >
      <img
        alt=""
        src={valley}
        fetchPriority="high"
        className="absolute inset-0 -z-20 size-full object-cover object-[76%_40%]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-linear-to-r from-[#100928]/95 via-[#160f36]/65 to-transparent to-75% sm:via-[#160f36]/25 sm:to-65%"
      />
      <div className="min-w-0 max-w-[66%] drop-shadow-md">
        <h1 className="mb-4 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Moments
        </h1>
        <h2
          id="moments-balance"
          className="font-mono text-[11px] font-bold tracking-[0.16em] text-amber-200 uppercase sm:text-xs"
        >
          Current balance
        </h2>
        {balance.isPending ? (
          <Skeleton className="mt-2 h-7 w-24" aria-label="Loading balance" />
        ) : balance.isError ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span role="alert" className="text-sm">
              Could not load the balance.
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={balance.isFetching}
              onClick={() => void balance.refetch()}
            >
              Retry balance
            </Button>
          </div>
        ) : (
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <MomentsAmount
              amount={balance.data.balance}
              className="max-w-full text-3xl leading-tight tracking-tight text-amber-300 sm:text-5xl dark:text-amber-300 [&>span]:min-w-0 [&>span]:wrap-anywhere [&>svg]:size-[0.8em] [&>svg]:text-amber-300 dark:[&>svg]:text-amber-300"
            />
          </p>
        )}
        <p className="mt-3 max-w-xs text-xs leading-relaxed font-medium text-violet-100 sm:text-sm">
          Earn Moments as you progress through Stride journeys.
        </p>
      </div>
    </section>
  );
}

function RewardHistory() {
  const history = useMomentsHistory();
  const journeys = useJourneys();
  const names = new Map(
    journeys.data?.map(({ id, name }) => [String(id), name]),
  );
  const postings = history.data?.pages.flatMap((page) => page.items);
  const [filter, setFilter] = useState("all");
  const visible = postings?.filter(
    ({ kind }) =>
      filter === "all" ||
      (filter === "earned" ? kind === "award" : kind !== "award"),
  );
  return (
    <section
      aria-labelledby="moments-history"
      className="overflow-hidden rounded-3xl border border-border/70 bg-card/80 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4 sm:px-5">
        <h2
          id="moments-history"
          className="flex items-center gap-2 text-base font-bold tracking-tight sm:text-lg"
        >
          <History
            aria-hidden="true"
            className="size-5 text-sky-700 dark:text-sky-300"
          />{" "}
          Reward history
        </h2>
        <div
          role="group"
          aria-label="Filter reward history"
          className="flex flex-wrap rounded-xl border border-border/70 bg-muted/50 p-1"
        >
          {Object.entries({
            all: "All",
            earned: "Earned",
            adjustments: "Adjustments",
          }).map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant="ghost"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className="h-8 rounded-lg px-3 text-xs text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      {history.isPending ? (
        <div className="space-y-3 p-4" aria-label="Loading history">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : visible?.length ? (
        <ul className="py-1">
          {visible.map((posting) => {
            const journeyId =
              posting.source_context === "stride"
                ? /^journey:(\d+):/.exec(posting.entitlement_key)?.[1]
                : undefined;
            return (
              <HistoryRow
                key={posting.id}
                posting={posting}
                journey={journeyId ? names.get(journeyId) : undefined}
              />
            );
          })}
        </ul>
      ) : !history.isError ? (
        <p className="p-5 text-sm text-muted-foreground">
          {history.hasNextPage
            ? "No matching entries in the loaded history. Load older activity to see more."
            : filter === "adjustments"
              ? "No rewards have been reversed or restored."
              : "No earnings yet. Complete a chapter, earn an achievement or finish a journey to get started."}
        </p>
      ) : null}
      {history.isError && (
        <p role="alert" className="px-4 py-3 text-sm text-destructive">
          {history.isFetchNextPageError
            ? "Could not load older activity."
            : "Could not load Moments history."}
        </p>
      )}
      {(history.hasNextPage || history.isError) && (
        <div className="flex justify-center border-t border-border/60 px-4 py-3 sm:px-5">
          <Button
            variant="outline"
            size="sm"
            disabled={history.isFetching}
            onClick={() => {
              if (history.isError && !history.isFetchNextPageError) {
                void history.refetch();
              } else {
                void history.fetchNextPage();
              }
            }}
          >
            {history.isFetching
              ? "Loading…"
              : history.isError
                ? "Retry history"
                : "Load older activity"}
          </Button>
        </div>
      )}
    </section>
  );
}
