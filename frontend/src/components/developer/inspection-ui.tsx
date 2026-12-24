import { AlertCircle, RefreshCw, type LucideIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export const inspectionPanel =
  "min-w-0 rounded-3xl border border-border/70 bg-card/85 shadow-sm";
export const inspectionAccent = "text-teal-700 dark:text-teal-300";

type InspectionView = {
  value: string;
  label: string;
  icon: LucideIcon;
  ref?: Ref<HTMLButtonElement>;
};

export function InspectionHeader({
  icon: Icon,
  title,
  description,
  views,
  statistics,
  refreshing,
  onRefresh,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  views: readonly [InspectionView, ...InspectionView[]];
  statistics: { label: string; value: string | number }[] | undefined;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <section className="relative isolate overflow-hidden rounded-2xl border border-teal-500/25 bg-card/85 px-3 py-3 shadow-sm sm:px-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle,var(--color-teal-500)_0.7px,transparent_1.3px)] bg-size-[16px_16px] opacity-25 mask-[linear-gradient(255deg,black,transparent_56%)]"
      />
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-2xl border border-teal-500/25 bg-teal-500/10",
              inspectionAccent,
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
          </span>
          <div>
            <h2 className="text-lg leading-tight font-bold tracking-tight sm:text-xl">
              {title}
            </h2>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
              {description}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 shrink-0 gap-1.5 rounded-2xl px-2.5 text-xs"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <RefreshCw
            aria-hidden="true"
            className={cn("size-3.5", refreshing && "animate-spin")}
          />
          Sync
        </Button>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-teal-500/20 pt-2">
        <TabsList
          aria-label={`${title} views`}
          className="h-auto max-w-full flex-wrap justify-start gap-0.5 rounded-2xl border border-border/70 bg-background/65 p-0.5"
        >
          {views.map(({ value, label, icon: ViewIcon, ref }) => (
            <TabsTrigger
              key={value}
              ref={ref}
              value={value}
              className="h-8 gap-1.5 rounded-2xl px-2.5 text-xs data-[state=active]:bg-teal-500/10 data-[state=active]:text-teal-700 data-[state=active]:shadow-none dark:data-[state=active]:text-teal-300"
            >
              <ViewIcon aria-hidden="true" className="size-3.5" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {statistics && (
          <dl className="ml-auto flex flex-wrap justify-end gap-x-3 gap-y-1">
            {statistics.map(({ label, value }) => (
              <div
                key={label}
                className="flex flex-row-reverse items-baseline gap-1"
              >
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd
                  className={cn(
                    "font-mono text-sm font-bold tabular-nums",
                    inspectionAccent,
                  )}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

export function InspectionLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn(inspectionPanel, "space-y-3 p-5")}
    >
      <span className="sr-only">{label}</span>
      <Skeleton className="h-5 w-36 rounded-xl" />
      <Skeleton className="h-14 rounded-2xl" />
      <Skeleton className="h-14 rounded-2xl" />
    </div>
  );
}

export function InspectionMessage({
  children,
  onRetry,
}: {
  children: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <div
      role={onRetry ? "alert" : "status"}
      className={cn(
        inspectionPanel,
        "flex min-h-24 flex-wrap items-center justify-between gap-3 p-4 text-sm text-muted-foreground",
      )}
    >
      <span className="flex items-center gap-2">
        {onRetry && (
          <AlertCircle
            className="size-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
        )}
        {children}
      </span>
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-xl"
          onClick={onRetry}
        >
          Retry
        </Button>
      )}
    </div>
  );
}
