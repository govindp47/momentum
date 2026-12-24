import { createFileRoute } from "@tanstack/react-router";
import { Activity, Bug, List, Server } from "lucide-react";
import { useState, type ReactNode } from "react";

import {
  BackendEventFilters,
  FrontendEventFilters,
} from "@/components/developer/event-filters";
import { EventList } from "@/components/developer/event-list";
import {
  InspectionHeader,
  InspectionLoading,
  InspectionMessage,
  inspectionAccent,
  inspectionPanel,
} from "@/components/developer/inspection-ui";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  useBackendLogs,
  useFrontendErrors,
} from "@/hooks/queries/use-developer-events";
import {
  DEFAULT_BACKEND_FILTERS,
  DEFAULT_FRONTEND_FILTERS,
} from "@/lib/developer-filters";
import { cn } from "@/lib/utils";
import type {
  BackendLogFilters,
  FrontendErrorFilters,
} from "@/types/developer";

export const Route = createFileRoute("/developer/events")({
  head: () => ({
    meta: [
      { title: "Signal Desk · Control Room" },
      {
        name: "description",
        content:
          "Review frontend errors and backend logs captured by Momentum.",
      },
    ],
  }),
  component: SignalDesk,
});

function EventFeed({
  filters,
  children,
}: {
  filters: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label="Event feed"
      className={cn(inspectionPanel, "overflow-hidden")}
    >
      <h3 className="flex items-center gap-2 p-3 text-sm font-bold tracking-tight sm:px-4">
        <List aria-hidden="true" className={cn("size-4", inspectionAccent)} />
        Event feed
      </h3>
      {filters}
      <div className="p-3 sm:px-4">{children}</div>
    </section>
  );
}

function SignalDesk() {
  const [tab, setTab] = useState("frontend");
  const [frontendFilters, setFrontendFilters] = useState<FrontendErrorFilters>(
    DEFAULT_FRONTEND_FILTERS,
  );
  const [backendFilters, setBackendFilters] = useState<BackendLogFilters>(
    DEFAULT_BACKEND_FILTERS,
  );
  const frontend = useFrontendErrors(frontendFilters, tab === "frontend");
  const backend = useBackendLogs(backendFilters, tab === "backend");
  const activeFeed = tab === "frontend" ? frontend : backend;

  return (
    <Tabs value={tab} onValueChange={setTab} className="space-y-4">
      <InspectionHeader
        icon={Activity}
        title="Signal Desk"
        description="Trace frontend errors and backend logs from one place."
        views={[
          { value: "frontend", label: "Frontend Errors", icon: Bug },
          { value: "backend", label: "Backend Logs", icon: Server },
        ]}
        statistics={
          activeFeed.isSuccess
            ? [{ label: "events shown", value: activeFeed.data.length }]
            : undefined
        }
        refreshing={activeFeed.isFetching}
        onRefresh={() => void activeFeed.refetch()}
      />

      <TabsContent value="frontend" className="mt-0">
        <EventFeed
          filters={
            <FrontendEventFilters
              filters={frontendFilters}
              onApply={setFrontendFilters}
            />
          }
        >
          {frontend.isPending ? (
            <InspectionLoading label="Loading frontend errors" />
          ) : frontend.isError ? (
            <InspectionMessage onRetry={() => void frontend.refetch()}>
              Frontend errors couldn’t load.
            </InspectionMessage>
          ) : frontend.data.length === 0 ? (
            <InspectionMessage>
              No frontend errors match these filters.
            </InspectionMessage>
          ) : (
            <EventList kind="frontend" events={frontend.data} />
          )}
        </EventFeed>
      </TabsContent>
      <TabsContent value="backend" className="mt-0">
        <EventFeed
          filters={
            <BackendEventFilters
              filters={backendFilters}
              onApply={setBackendFilters}
            />
          }
        >
          {backend.isPending ? (
            <InspectionLoading label="Loading backend logs" />
          ) : backend.isError ? (
            <InspectionMessage onRetry={() => void backend.refetch()}>
              Backend logs couldn’t load.
            </InspectionMessage>
          ) : backend.data.length === 0 ? (
            <InspectionMessage>
              No backend events match these filters.
            </InspectionMessage>
          ) : (
            <EventList kind="backend" events={backend.data} />
          )}
        </EventFeed>
      </TabsContent>
    </Tabs>
  );
}
