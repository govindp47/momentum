import { format, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import { useId, useState } from "react";
import { AchievementDropdown } from "@/components/stride/achievement-dropdown";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type DateBounds = { start: string; end: string };
export type DateRange =
  { kind: "30" | "90" | "year" } | ({ kind: "custom" } & DateBounds);

const dateOptions = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "year", label: "Past year" },
  { value: "custom", label: "Custom dates…" },
];

export function StrideDateRangeControl({
  id,
  label,
  range,
  setRange,
  bounds,
  today,
  className,
}: {
  id: string;
  label: string;
  range: DateRange;
  setRange: (value: DateRange) => void;
  bounds: DateBounds;
  today: string;
  className: string;
}) {
  const [customOpen, setCustomOpen] = useState(false);

  return (
    <>
      <AchievementDropdown
        id={id}
        ariaLabel={label}
        value={range.kind === "custom" ? "" : range.kind}
        placeholder={range.kind === "custom" ? displayRange(range) : undefined}
        groups={[{ options: dateOptions }]}
        className={className}
        optionsWidth="10rem"
        onValueChange={(value) => {
          if (value === "custom") setCustomOpen(true);
          else if (value === "30" || value === "90" || value === "year")
            setRange({ kind: value });
        }}
      />
      <Dialog open={customOpen} onOpenChange={setCustomOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="w-[calc(100%-2rem)] gap-4 rounded-4xl border-border/70 bg-card p-5 shadow-lg sm:max-w-md sm:rounded-4xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById(id)?.focus();
          }}
        >
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-base font-bold tracking-tight">
              <CalendarDays
                aria-hidden="true"
                className="size-4 text-violet-700 dark:text-violet-300"
              />
              Custom dates
            </DialogTitle>
          </DialogHeader>
          {customOpen && (
            <DateRangeForm
              bounds={bounds}
              today={today}
              apply={(dates) => {
                setRange({ kind: "custom", ...dates });
                setCustomOpen(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function displayRange({ start, end }: DateBounds) {
  const startDate = parseISO(start);
  const endDate = parseISO(end);
  if (start === end) return format(startDate, "MMM d, yyyy");
  const pattern =
    startDate.getFullYear() === endDate.getFullYear() ? "MMM d" : "MMM d, yy";
  return `${format(startDate, pattern)} – ${format(endDate, pattern)}`;
}

function DateRangeForm({
  bounds,
  today,
  apply,
}: {
  bounds: DateBounds;
  today: string;
  apply: (bounds: DateBounds) => void;
}) {
  const startId = useId();
  const endId = useId();
  const [start, setStart] = useState(bounds.start);
  const [end, setEnd] = useState(bounds.end);
  const valid = Boolean(start && end && start <= end && end <= today);
  const inputClass =
    "mt-1 h-9 min-w-0 rounded-xl border-border/70 bg-background/50 text-sm";

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) apply({ start, end });
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <Label
            htmlFor={startId}
            className="text-[11px] font-bold tracking-wider uppercase"
          >
            From
          </Label>
          <Input
            id={startId}
            type="date"
            value={start}
            max={end || today}
            required
            className={inputClass}
            onChange={(event) => setStart(event.target.value)}
          />
        </div>
        <div className="min-w-0">
          <Label
            htmlFor={endId}
            className="text-[11px] font-bold tracking-wider uppercase"
          >
            Through
          </Label>
          <Input
            id={endId}
            type="date"
            value={end}
            min={start}
            max={today}
            required
            className={inputClass}
            onChange={(event) => setEnd(event.target.value)}
          />
        </div>
      </div>
      <DialogFooter className="gap-2 sm:gap-2">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="rounded-3xl">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!valid} className="rounded-3xl">
          Apply dates
        </Button>
      </DialogFooter>
    </form>
  );
}
