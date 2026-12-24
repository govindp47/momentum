import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Layers3,
  Route,
  Search,
} from "lucide-react";
import { Fragment, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useApiCatalog } from "@/hooks/queries/use-developer-inspection";
import { cn } from "@/lib/utils";
import type { ApiOperation } from "@/types/developer";

import {
  InspectionHeader,
  InspectionLoading,
  InspectionMessage,
  inspectionAccent,
  inspectionPanel,
} from "./inspection-ui";
import { MethodLabel, OperationBrief, RoutePath } from "./route-brief";
import { methodTheme } from "./route-method-theme";

const PAGE_SIZE = 8;

function serviceName(operation: ApiOperation) {
  return operation.tags[0] ?? "Other routes";
}

function operationKey(operation: ApiOperation) {
  return `${operation.method} ${operation.path}`;
}

function ServiceTile({
  label,
  routes,
  selected,
  onSelect,
}: {
  label: string;
  routes: ApiOperation[];
  selected: boolean;
  onSelect: () => void;
}) {
  const methodCounts = new Map<string, number>();
  for (const route of routes) {
    methodCounts.set(route.method, (methodCounts.get(route.method) ?? 0) + 1);
  }
  const methodMix = Array.from(methodCounts).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "group relative flex min-h-13 min-w-0 cursor-pointer flex-col justify-between gap-2 rounded-2xl border px-2.5 py-2 sm:min-h-16 sm:py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500",
        selected
          ? "border-teal-500/50 bg-teal-500/10"
          : "border-border/75 bg-background/65 hover:border-teal-500/40 hover:bg-teal-500/5",
      )}
    >
      <span className="flex min-w-0 items-start justify-between gap-1">
        <span
          className={cn(
            "text-xs leading-tight font-semibold wrap-anywhere",
            selected && inspectionAccent,
          )}
        >
          {label}
        </span>
        <span className="font-mono text-[10px] leading-tight text-muted-foreground tabular-nums">
          {routes.length}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="flex h-1 w-full gap-0.5 overflow-hidden rounded-full bg-muted/70"
        title={methodMix
          .map(([method, count]) => `${method} ${count}`)
          .join(" · ")}
      >
        {methodMix.map(([method, count]) => (
          <span
            key={method}
            style={{ flexGrow: count }}
            className={cn(
              "basis-0",
              methodTheme[method]?.marker ?? "bg-muted-foreground",
            )}
          />
        ))}
      </span>
    </button>
  );
}

function AtlasBrowser({ operations }: { operations: ApiOperation[] }) {
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("");
  const [service, setService] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const serviceGroups = new Map<string, ApiOperation[]>();
  for (const operation of operations) {
    const service = serviceName(operation);
    const group = serviceGroups.get(service) ?? [];
    group.push(operation);
    serviceGroups.set(service, group);
  }

  const services = Array.from(serviceGroups).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const scopedRoutes = service
    ? (serviceGroups.get(service) ?? [])
    : services.flatMap(([, routes]) => routes);
  const methods = Array.from(
    new Set(scopedRoutes.map(({ method }) => method)),
  ).sort();
  const keyword = search.trim().toLowerCase();
  const matches = scopedRoutes.filter(
    (route) =>
      (!method || route.method === method) &&
      [operationKey(route), route.summary, ...route.tags]
        .join(" ")
        .toLowerCase()
        .includes(keyword),
  );
  const lastPage = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1);
  const page = Math.min(pageIndex, lastPage);
  const start = page * PAGE_SIZE;
  const visible = matches.slice(start, start + PAGE_SIZE);
  const selectedRoute = visible.find(
    (route) => operationKey(route) === selected,
  );
  const preview = selectedRoute ?? visible[0];

  function resetPage() {
    setPageIndex(0);
    setSelected(null);
  }

  return (
    <div className="space-y-4">
      <section
        aria-labelledby="atlas-services"
        className={cn(
          inspectionPanel,
          "relative isolate space-y-3 overflow-hidden border-teal-500/20 p-3 sm:p-4",
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle,var(--color-teal-500)_0.7px,transparent_1.3px)] bg-size-[16px_16px] opacity-15 mask-[linear-gradient(230deg,black,transparent_80%)]"
        />
        <h3
          id="atlas-services"
          className="flex items-center gap-2 text-sm font-bold"
        >
          <Compass
            aria-hidden="true"
            className={cn("size-4", inspectionAccent)}
          />
          Service map
        </h3>
        <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6">
          {[["", operations] as const, ...services].map(([name, routes]) => (
            <ServiceTile
              key={name}
              label={name || "All services"}
              routes={routes}
              selected={service === name}
              onSelect={() => {
                setService(name);
                if (method && !routes.some((route) => route.method === method))
                  setMethod("");
                resetPage();
              }}
            />
          ))}
        </div>
      </section>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <section
          aria-labelledby="atlas-routes"
          className={cn(inspectionPanel, "space-y-3 p-3 sm:p-4")}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              id="atlas-routes"
              className="flex items-center gap-2 text-sm font-bold"
            >
              <Layers3
                aria-hidden="true"
                className={cn("size-4", inspectionAccent)}
              />
              {service || "Route index"}
            </h3>
            <span
              role="status"
              className="font-mono text-[11px] text-muted-foreground tabular-nums"
            >
              {visible.length
                ? `${start + 1}–${start + visible.length} of ${matches.length}`
                : "0 routes"}
            </span>
          </div>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              className="rounded-xl bg-background/60 pl-9 text-sm"
              type="search"
              aria-label="Search HTTP operations"
              placeholder="Find by name or path…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                resetPage();
              }}
            />
          </div>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter by HTTP method"
          >
            {["", ...methods].map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={method === value}
                onClick={() => {
                  setMethod(value);
                  resetPage();
                }}
                className={cn(
                  "min-h-7 cursor-pointer rounded-lg border px-2 font-mono text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500",
                  method === value
                    ? (methodTheme[value]?.label ??
                        "border-teal-500/35 bg-teal-500/10 " + inspectionAccent)
                    : "border-border/65 text-muted-foreground hover:border-teal-500/35 hover:text-foreground",
                )}
              >
                {value || "Any method"}
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <InspectionMessage>No routes match this view.</InspectionMessage>
          ) : (
            <ul
              aria-label="Matching operations"
              className="space-y-1 border-t border-border/65 pt-2"
            >
              {visible.map((operation, index) => {
                const key = operationKey(operation);
                const active = operation === selectedRoute;
                const group = serviceName(operation);
                const previous = visible[index - 1];
                return (
                  <Fragment key={key}>
                    {!service &&
                      (!previous || group !== serviceName(previous)) && (
                        <li
                          aria-hidden="true"
                          className="px-2 pt-1 text-[10px] font-semibold text-muted-foreground"
                        >
                          {group}
                        </li>
                      )}
                    <li className="min-w-0">
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const narrow =
                            window.matchMedia("(width < 64rem)").matches;
                          setSelected(narrow && active ? null : key);
                        }}
                        className={cn(
                          "group flex w-full min-w-0 cursor-pointer items-start gap-2 rounded-xl border px-2 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500",
                          active
                            ? "border-teal-500/35 bg-teal-500/10"
                            : "border-transparent hover:border-border/80 hover:bg-background/65",
                          !selectedRoute &&
                            operation === preview &&
                            "lg:border-teal-500/25 lg:bg-teal-500/5",
                        )}
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="text-xs leading-snug font-semibold wrap-anywhere">
                            {operation.summary}
                          </span>
                          <span className="text-[11px] leading-normal text-muted-foreground">
                            <RoutePath path={operation.path} />
                          </span>
                        </span>
                        <MethodLabel method={operation.method} />
                        <ChevronRight
                          aria-hidden="true"
                          className={cn(
                            "mt-0.5 hidden size-3.5 shrink-0 lg:block",
                            inspectionAccent,
                          )}
                        />
                        <ChevronDown
                          aria-hidden="true"
                          className={cn(
                            "mt-0.5 size-3.5 shrink-0 lg:hidden",
                            inspectionAccent,
                            active && "rotate-180",
                          )}
                        />
                      </button>
                      {active && (
                        <div className="mt-1 mb-2 lg:hidden">
                          <OperationBrief operation={operation} />
                        </div>
                      )}
                    </li>
                  </Fragment>
                );
              })}
            </ul>
          )}

          {lastPage > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-border/65 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-xl"
                disabled={page === 0}
                onClick={() => {
                  setPageIndex(page - 1);
                  setSelected(null);
                }}
              >
                <ChevronLeft aria-hidden="true" /> Previous
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                {page + 1} / {lastPage + 1}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-xl"
                disabled={page === lastPage}
                onClick={() => {
                  setPageIndex(page + 1);
                  setSelected(null);
                }}
              >
                Next <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          )}
        </section>
        {preview && (
          <div
            role="region"
            aria-label="Selected operation"
            tabIndex={0}
            className="hidden min-w-0 rounded-3xl focus-visible:outline-2 focus-visible:outline-teal-500 lg:sticky lg:top-18 lg:block lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
          >
            <OperationBrief operation={preview} />
          </div>
        )}
      </div>
    </div>
  );
}

export function RouteAtlas() {
  const query = useApiCatalog();
  const data = query.isError ? undefined : query.data;

  return (
    <Tabs defaultValue="operations" className="space-y-4">
      <InspectionHeader
        icon={Route}
        title="Route Atlas"
        description="Find an HTTP operation by service, method, or path and inspect its contract."
        views={[
          { value: "operations", label: "Endpoint Explorer", icon: Compass },
        ]}
        statistics={
          data && [
            { label: "operations", value: data.operations.length },
            {
              label: "service groups",
              value: new Set(data.operations.map(serviceName)).size,
            },
            { label: "API version", value: data.version },
          ]
        }
        refreshing={query.isFetching}
        onRefresh={() => void query.refetch()}
      />
      <TabsContent value="operations" className="mt-0">
        {query.isPending ? (
          <InspectionLoading label="Mapping backend routes" />
        ) : query.isError ? (
          <InspectionMessage onRetry={() => void query.refetch()}>
            The route inventory couldn’t load.
          </InspectionMessage>
        ) : (
          <AtlasBrowser operations={query.data.operations} />
        )}
      </TabsContent>
    </Tabs>
  );
}
