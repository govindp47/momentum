import {
  AlertCircle,
  AlertTriangle,
  Braces,
  Bug,
  ChevronDown,
  CircleAlert,
  Clock3,
  Code2,
  Info,
  MapPin,
  Server,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useId, useState } from "react";

import { cn } from "@/lib/utils";
import type {
  BackendLogEventResponse,
  FrontendErrorEventResponse,
} from "@/types/developer";

import { inspectionAccent } from "./inspection-ui";

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

const severityStyles = {
  critical: {
    Icon: CircleAlert,
    tone: "border-destructive/65 bg-destructive/15 text-destructive",
  },
  error: {
    Icon: AlertCircle,
    tone: "border-destructive/40 bg-destructive/10 text-destructive",
  },
  warning: {
    Icon: AlertTriangle,
    tone: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  info: {
    Icon: Info,
    tone: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
};

function SeverityBadge({ level }: { level: string }) {
  const normalized = level.toLowerCase();
  const { Icon, tone } =
    normalized === "critical" ||
    normalized === "error" ||
    normalized === "warning" ||
    normalized === "info"
      ? severityStyles[normalized]
      : {
          Icon: Code2,
          tone: "border-border bg-muted/50 text-muted-foreground",
        };

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold wrap-anywhere uppercase",
        tone,
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      {level}
    </span>
  );
}

function DetailGrid({ children }: { children: React.ReactNode }) {
  return (
    <dl className="min-w-0 divide-y divide-border/60 rounded-xl border border-border/70 bg-background/55 px-2.5">
      {children}
    </dl>
  );
}

function Detail({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 py-1.5">
      <dt className="text-[11px] wrap-anywhere text-muted-foreground">
        {label}
      </dt>
      <dd className="font-mono text-[11px] leading-relaxed wrap-anywhere">
        {String(value)}
      </dd>
    </div>
  );
}

function DetailSection({
  title,
  icon: Icon,
  wide = false,
  children,
}: {
  title: string;
  icon: LucideIcon;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("min-w-0 space-y-2", wide && "lg:col-span-2")}>
      <h4 className="flex items-center gap-2 text-xs font-semibold">
        <Icon className={cn("size-3.5", inspectionAccent)} aria-hidden="true" />
        {title}
      </h4>
      {children}
    </section>
  );
}

function Trace({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
        {label}
      </p>
      <pre
        tabIndex={0}
        aria-label={label}
        className="max-h-80 overflow-auto rounded-xl border border-border/70 bg-background/70 p-2.5 font-mono text-[11px] leading-relaxed focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500"
      >
        {value}
      </pre>
    </div>
  );
}

function Metadata({ value }: { value: Record<string, unknown> | null }) {
  if (!value || Object.keys(value).length === 0) return null;
  return <Trace label="Metadata" value={JSON.stringify(value, null, 2)} />;
}

const detailLayout =
  "grid min-w-0 items-start gap-x-4 gap-y-3 rounded-b-xl border-t border-teal-500/20 bg-teal-500/4 px-3 py-3 lg:grid-cols-2";

function FrontendDetails({ event }: { event: FrontendErrorEventResponse }) {
  return (
    <div className={detailLayout}>
      <DetailSection title="Summary" icon={Bug}>
        <DetailGrid>
          <Detail label="Severity" value={event.level} />
          <Detail label="Timestamp" value={formatTimestamp(event.timestamp)} />
          <Detail label="Source" value={event.source} />
          <Detail label="Error name" value={event.error_name} />
          <Detail label="Message" value={event.message} />
          <Detail label="Fingerprint" value={event.fingerprint} />
        </DetailGrid>
      </DetailSection>

      <DetailSection title="Request" icon={MapPin}>
        <DetailGrid>
          <Detail label="Method" value={event.http_method} />
          <Detail label="Endpoint" value={event.endpoint} />
          <Detail label="Route" value={event.route} />
          <Detail label="Status" value={event.status_code} />
          <Detail label="URL" value={event.url} />
        </DetailGrid>
      </DetailSection>

      {(event.stack || event.component_stack || event.cause) && (
        <DetailSection title="Exception" icon={AlertCircle} wide>
          <div className="space-y-3">
            <Trace label="Stack trace" value={event.stack} />
            <Trace label="Component stack" value={event.component_stack} />
            <Trace label="Cause" value={event.cause} />
          </div>
        </DetailSection>
      )}

      <DetailSection title="Runtime" icon={Code2}>
        <DetailGrid>
          <Detail label="Application version" value={event.app_version} />
          <Detail label="User agent" value={event.user_agent} />
          <Detail
            label="Viewport"
            value={`${event.viewport_width} × ${event.viewport_height}`}
          />
          <Detail label="Online" value={event.online_status ? "Yes" : "No"} />
        </DetailGrid>
      </DetailSection>

      <DetailSection title="Context" icon={Braces}>
        <DetailGrid>
          <Detail label="Operation" value={event.operation} />
          <Detail label="Component" value={event.component} />
          <Detail label="File" value={event.filename} />
          <Detail label="Line" value={event.error_lineno} />
          <Detail label="Column" value={event.error_colno} />
          <Detail label="Stored" value={formatTimestamp(event.created_at)} />
        </DetailGrid>
        <Metadata value={event.metadata} />
      </DetailSection>
    </div>
  );
}

function BackendDetails({ event }: { event: BackendLogEventResponse }) {
  return (
    <div className={detailLayout}>
      <DetailSection title="Summary" icon={Server}>
        <DetailGrid>
          <Detail label="Severity" value={event.level} />
          <Detail label="Timestamp" value={formatTimestamp(event.timestamp)} />
          <Detail label="Source" value={event.source} />
          <Detail label="Logger" value={event.logger_name} />
          <Detail label="Exception" value={event.exception_type} />
          <Detail label="Fingerprint" value={event.fingerprint} />
        </DetailGrid>
      </DetailSection>

      <DetailSection title="Request" icon={MapPin}>
        <DetailGrid>
          <Detail label="Method" value={event.method} />
          <Detail label="Path" value={event.path} />
          <Detail label="Route" value={event.route} />
          <Detail label="Status" value={event.status_code} />
          <Detail label="Request ID" value={event.request_id} />
        </DetailGrid>
      </DetailSection>

      {event.traceback && (
        <DetailSection title="Exception" icon={AlertCircle} wide>
          <Trace label="Traceback" value={event.traceback} />
        </DetailSection>
      )}

      <DetailSection title="Runtime" icon={Code2}>
        <DetailGrid>
          <Detail
            label="Application version"
            value={event.application_version}
          />
          <Detail label="Environment" value={event.environment} />
          <Detail label="Python" value={event.python_version} />
          <Detail label="Process" value={event.process_id} />
          <Detail label="Thread" value={event.thread_id} />
          <Detail label="Module" value={event.module} />
          <Detail label="Function" value={event.function} />
        </DetailGrid>
      </DetailSection>

      <DetailSection title="Context" icon={Braces}>
        <DetailGrid>
          <Detail label="Operation" value={event.operation} />
          <Detail label="Component" value={event.component} />
          <Detail label="Stored" value={formatTimestamp(event.created_at)} />
        </DetailGrid>
        <Metadata value={event.metadata} />
      </DetailSection>
    </div>
  );
}

type EventListProps =
  | { kind: "frontend"; events: FrontendErrorEventResponse[] }
  | { kind: "backend"; events: BackendLogEventResponse[] };

function EventCards({
  events,
  expanded,
  setExpanded,
  kind,
}: {
  events: Array<{
    db_id: number;
    level: string;
    message: string;
    timestamp: string;
    location: string;
    context: string | null;
    details: React.ReactNode;
  }>;
  expanded: string | null;
  setExpanded: (value: string | null) => void;
  kind: "frontend" | "backend";
}) {
  const id = useId();
  return (
    <ul aria-label="Matching events" className="space-y-1">
      {events.map((event) => {
        const key = `${kind}-${event.db_id}`;
        const isExpanded = expanded === key;
        const detailsId = `${id}-${key}`;

        return (
          <li
            key={key}
            className={cn(
              "min-w-0 rounded-xl border transition-colors",
              isExpanded
                ? "border-teal-500/35 bg-teal-500/5"
                : "border-transparent hover:border-border/80 hover:bg-background/60",
            )}
          >
            <button
              type="button"
              className="grid w-full min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 rounded-xl px-2.5 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500 sm:grid-cols-[6rem_minmax(0,1fr)_auto_1rem]"
              aria-expanded={isExpanded}
              aria-controls={isExpanded ? detailsId : undefined}
              onClick={() => setExpanded(isExpanded ? null : key)}
            >
              <span className="col-start-1 row-start-1">
                <SeverityBadge level={event.level} />
              </span>
              <span className="col-start-1 row-start-2 min-w-0 sm:col-start-2 sm:row-start-1">
                <span className="block text-sm leading-snug font-semibold wrap-anywhere">
                  {event.message}
                </span>
                <span className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono text-[11px] wrap-anywhere text-muted-foreground">
                  <span className="min-w-0">{event.location}</span>
                  {event.context && (
                    <span className="min-w-0 rounded-md bg-muted/55 px-1.5 py-0.5">
                      {event.context}
                    </span>
                  )}
                </span>
              </span>
              <time
                className="col-start-1 row-start-3 inline-flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground tabular-nums sm:col-start-3 sm:row-start-1 sm:pt-0.5"
                dateTime={event.timestamp}
              >
                <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                {formatTimestamp(event.timestamp)}
              </time>
              <ChevronDown
                className={cn(
                  "col-start-2 row-start-1 mt-0.5 size-4 transition-transform motion-reduce:transition-none sm:col-start-4",
                  inspectionAccent,
                  isExpanded && "rotate-180",
                )}
                aria-hidden="true"
              />
            </button>
            {isExpanded && <div id={detailsId}>{event.details}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export function EventList(props: EventListProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (props.kind === "frontend") {
    return (
      <EventCards
        kind="frontend"
        expanded={expanded}
        setExpanded={setExpanded}
        events={props.events.map((event) => ({
          db_id: event.db_id,
          level: event.level,
          message: event.message,
          timestamp: event.timestamp,
          location: event.endpoint || event.route || event.source,
          context: event.error_name,
          details: <FrontendDetails event={event} />,
        }))}
      />
    );
  }

  return (
    <EventCards
      kind="backend"
      expanded={expanded}
      setExpanded={setExpanded}
      events={props.events.map((event) => ({
        db_id: event.db_id,
        level: event.level,
        message: event.message,
        timestamp: event.timestamp,
        location: event.path || event.route || event.logger_name,
        context: event.exception_type,
        details: <BackendDetails event={event} />,
      }))}
    />
  );
}
