import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Route as RouteIcon, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JourneySummaryCard } from "@/components/stride/journey-summary-card";
import { useJourneys } from "@/hooks/queries/use-stride";
import type { JourneyStatus } from "@/types/stride";

export const Route = createFileRoute("/stride/journeys/")({
  head: () => ({
    meta: [
      { title: "Journeys — Stride" },
      {
        name: "description",
        content: "Review, filter, and manage every personal journey in Stride.",
      },
    ],
  }),
  component: JourneysPage,
});

const STATUS_FILTERS: Array<{
  value: JourneyStatus;
  label: string;
}> = [
  { value: "active", label: "Active" },
  { value: "planned", label: "On deck" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

function JourneysPage() {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<JourneyStatus>("active");
  const [resultsMinHeight, setResultsMinHeight] = useState(0);
  const resultsRef = useRef<HTMLDivElement>(null);

  const { data: journeys, isLoading, error } = useJourneys();

  const shown = useMemo(() => {
    if (!journeys) return [];

    return journeys.filter((j) => {
      if (j.status !== statusFilter) return false;
      if (query && !j.name.toLowerCase().includes(query.toLowerCase()))
        return false;

      return true;
    });
  }, [journeys, query, statusFilter]);

  const statusCounts: Record<JourneyStatus, number> = {
    active: 0,
    planned: 0,
    paused: 0,
    completed: 0,
    archived: 0,
  };
  for (const { status } of journeys ?? []) statusCounts[status]++;

  const handleStatusFilterChange = (status: JourneyStatus) => {
    if (status === statusFilter) return;

    const currentResultsHeight = resultsRef.current?.offsetHeight ?? 0;
    setResultsMinHeight((height) => Math.max(height, currentResultsHeight));
    setStatusFilter(status);
  };

  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-7 pb-12 md:space-y-8">
        <StridePageIntro
          icon={RouteIcon}
          eyebrow="THE LONG VIEW"
          title="What are you moving toward?"
          description="The journeys you’re building, one milestone and one step at a time."
          action={
            <Button
              asChild
              className="w-full shrink-0 rounded-3xl shadow-sm sm:w-auto"
            >
              <Link to="/stride/journeys/new">
                <Plus className="h-4 w-4" />
                New journey
              </Link>
            </Button>
          }
        />

        <section className="space-y-3">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="inline-flex max-w-full overflow-x-auto rounded-3xl border border-border/70 bg-card/80 shadow-sm backdrop-blur-sm"
              role="tablist"
              aria-label="Journey status"
            >
              {STATUS_FILTERS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  onClick={() => handleStatusFilterChange(value)}
                  aria-selected={statusFilter === value}
                  className={`relative shrink-0 px-3 py-2 text-[13px] font-semibold transition-colors ${
                    statusFilter === value
                      ? "text-primary"
                      : "text-muted-foreground hover:bg-accent/30 hover:text-foreground"
                  }`}
                >
                  {label}
                  <span
                    className={`ml-1.5 ${
                      statusFilter === value
                        ? "text-primary"
                        : "text-muted-foreground"
                    }`}
                  >
                    ({statusCounts[value]})
                  </span>
                  {statusFilter === value && (
                    <span className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-primary" />
                  )}
                </button>
              ))}
            </div>

            <div className="flex h-10 min-w-0 items-center gap-2 rounded-3xl border border-border/70 bg-card/80 px-3 shadow-sm backdrop-blur-sm sm:w-64 sm:shrink-0">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search journeys…"
                aria-label="Search journeys"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
                  aria-label="Clear search"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>

        <div
          ref={resultsRef}
          className="@container"
          style={
            resultsMinHeight > 0
              ? { minHeight: `${resultsMinHeight}px` }
              : undefined
          }
        >
          {isLoading ? (
            <div className="grid gap-3 @min-[38rem]:grid-cols-2 @min-[58rem]:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((key) => (
                <Skeleton key={key} className="h-56 rounded-2xl" />
              ))}
            </div>
          ) : error ? (
            <div className="overflow-hidden rounded-xl border border-status-no/30 bg-status-no/5 p-8 text-center shadow-sm">
              <p className="text-xs font-medium text-status-no">
                Unable to load journeys. Please try again.
              </p>
            </div>
          ) : shown.length > 0 ? (
            <div className="grid gap-5 @min-[38rem]:grid-cols-2 @min-[58rem]:grid-cols-3">
              {shown.map((journey) => (
                <JourneySummaryCard key={journey.id} journey={journey} />
              ))}
            </div>
          ) : (
            <div className="animate-fade-up overflow-hidden p-2 text-center">
              <div className="mx-auto mb-2.5 flex h-9 w-9 items-center justify-center text-primary">
                <Search className="h-5 w-5" />
              </div>
              <p className="text-sm font-bold text-primary">
                No journeys found.
              </p>
              <p className="mt-1 text-[11px] font-medium text-muted-foreground">
                Try a different search or choose another status.
              </p>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
