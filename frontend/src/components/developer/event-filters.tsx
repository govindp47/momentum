import { Check, ChevronDown, ListFilter } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type {
  BackendLogFilters,
  EventDaysFilter,
  FrontendErrorFilters,
} from "@/types/developer";

import { inspectionAccent } from "./inspection-ui";

const DAYS_OPTIONS: Array<{ label: string; value: EventDaysFilter }> = [
  { label: "7 days", value: "7d" },
  { label: "30 days", value: "30d" },
  { label: "All time", value: "all" },
];

const SOURCE_OPTIONS = [
  { label: "All sources", value: "" },
  { label: "React", value: "react" },
  { label: "Window", value: "window" },
  { label: "Promise", value: "promise" },
  { label: "API", value: "api" },
  { label: "Application", value: "application" },
];

const toolbar =
  "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-teal-500/20 bg-teal-500/4 px-3 py-2 sm:px-4";

function FilterOptions<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { label: string; value: Value }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex max-w-full flex-wrap items-center gap-0.5 rounded-2xl border border-border/70 bg-card/80 p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-8 cursor-pointer rounded-xl px-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal-500",
            value === option.value
              ? "bg-teal-500/10 " + inspectionAccent
              : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SourceFilter({
  source,
  onChange,
}: {
  source: string;
  onChange: (source: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = SOURCE_OPTIONS.find((option) => option.value === source);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Filter frontend events by source: ${selected?.label ?? "All sources"}`}
          className="h-9 rounded-2xl bg-background/65"
        >
          <ListFilter aria-hidden="true" className={inspectionAccent} />
          {selected?.label ?? "All sources"}
          <ChevronDown aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        aria-label="Event sources"
        className="w-44 max-w-[calc(100vw-2rem)] rounded-2xl p-2"
      >
        <ul className="space-y-0.5">
          {SOURCE_OPTIONS.map((option) => (
            <li key={option.value}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={source === option.value}
                className={cn(
                  "h-8 w-full justify-between rounded-xl px-2",
                  source === option.value &&
                    "bg-teal-500/10 " + inspectionAccent,
                )}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
                {source === option.value && <Check aria-hidden="true" />}
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export function FrontendEventFilters({
  filters,
  onApply,
}: {
  filters: FrontendErrorFilters;
  onApply: (filters: FrontendErrorFilters) => void;
}) {
  return (
    <div className={toolbar}>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Severity</span>
        <FilterOptions
          label="Severity"
          value={filters.level}
          onChange={(level) => onApply({ ...filters, level })}
          options={[
            { label: "All", value: "" },
            { label: "Error", value: "error" },
            { label: "Warning", value: "warning" },
          ]}
        />
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <SourceFilter
          source={filters.source}
          onChange={(source) => onApply({ ...filters, source })}
        />
        <FilterOptions
          label="Time range"
          options={DAYS_OPTIONS}
          value={filters.days}
          onChange={(days) => onApply({ ...filters, days })}
        />
      </div>
    </div>
  );
}

export function BackendEventFilters({
  filters,
  onApply,
}: {
  filters: BackendLogFilters;
  onApply: (filters: BackendLogFilters) => void;
}) {
  return (
    <div className={toolbar}>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Severity</span>
        <FilterOptions
          label="Severity"
          value={filters.level}
          onChange={(level) => onApply({ ...filters, level })}
          options={[
            { label: "All", value: "" },
            { label: "Warning", value: "WARNING" },
            { label: "Error", value: "ERROR" },
            { label: "Critical", value: "CRITICAL" },
          ]}
        />
      </div>
      <FilterOptions
        label="Time range"
        options={DAYS_OPTIONS}
        value={filters.days}
        onChange={(days) => onApply({ ...filters, days })}
      />
    </div>
  );
}
