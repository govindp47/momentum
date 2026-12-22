import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PageIntro } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/ui/app-icon";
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
        content: "Review your Moments balance and history.",
      },
    ],
  }),
  component: MomentsPage,
});

const reasons: Record<string, string> = {
  achievement: "Achievement earned",
  chapter: "Chapter completed",
  journey: "Journey completed",
};

function HistoryRow({ posting }: { posting: MomentPostingResponse }) {
  const reason = reasons[posting.reason] ?? posting.reason.replaceAll("_", " ");
  const title =
    posting.kind === "award"
      ? reason
      : posting.kind === "reversal"
        ? `Reversal · ${reason}`
        : `Restored · ${reason}`;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 sm:px-5">
      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">
          <span className="capitalize">{posting.source_context}</span> ·{" "}
          <time dateTime={posting.effective_at}>
            {new Date(posting.effective_at).toLocaleDateString(undefined, {
              dateStyle: "medium",
            })}
          </time>
        </p>
      </div>
      <div className="text-right tabular-nums">
        <p>
          <MomentsAmount
            amount={posting.amount}
            signDisplay="exceptZero"
            showIcon={false}
          />
        </p>
        <p className="text-xs text-muted-foreground">
          <MomentsAmount amount={posting.base_amount} showIcon={false} /> ×{" "}
          {posting.boost_bps / 10_000}
        </p>
      </div>
    </li>
  );
}

function MomentsPage() {
  const balance = useMomentsBalance();
  const history = useMomentsHistory();
  const postings = history.data?.pages.flatMap((page) => page.items);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-5 pb-12">
        <PageIntro
          title="Moments"
          description="Review rewards and balance adjustments across Momentum."
        />
        <section
          aria-labelledby="moments-balance"
          className="rounded-xl border border-border/70 bg-card/80 p-5 shadow-sm"
        >
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                MOMENTS_THEME.badge,
              )}
            >
              <AppIcon name="moments" className="size-5" />
            </div>
            <div>
              <h2
                id="moments-balance"
                className="text-xs font-medium text-muted-foreground"
              >
                Current balance
              </h2>
              {balance.isPending ? (
                <Skeleton
                  className="mt-2 h-7 w-24"
                  aria-label="Loading balance"
                />
              ) : balance.isError ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span role="alert" className="text-sm">
                    Could not load the balance.
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={balance.isFetching}
                    onClick={() => void balance.refetch()}
                  >
                    Retry balance
                  </Button>
                </div>
              ) : (
                <p className="text-2xl">
                  <MomentsAmount
                    amount={balance.data.balance}
                    showIcon={false}
                  />
                </p>
              )}
            </div>
          </div>
        </section>

        <section
          aria-labelledby="moments-history"
          className="overflow-hidden rounded-xl border border-border/70 bg-card/80 shadow-sm"
        >
          <h2
            id="moments-history"
            className="border-b border-border/60 px-4 py-3 text-sm font-semibold sm:px-5"
          >
            History
          </h2>
          {history.isPending ? (
            <div className="space-y-3 p-4" aria-label="Loading history">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : postings?.length ? (
            <ul className="divide-y divide-border/60">
              {postings.map((posting) => (
                <HistoryRow key={posting.id} posting={posting} />
              ))}
            </ul>
          ) : !history.isError ? (
            <p className="p-5 text-sm text-muted-foreground">
              No Moments activity yet.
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
            <div className="border-t border-border/60 px-4 py-3 sm:px-5">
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
      </div>
    </AppShell>
  );
}
