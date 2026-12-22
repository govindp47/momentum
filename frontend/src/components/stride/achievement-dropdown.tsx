import type { CSSProperties } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface DropdownOption {
  value: string;
  label: string;
  color?: string;
  tint?: string;
  disabled?: boolean;
}

export function AchievementDropdown({
  id,
  value,
  onValueChange,
  groups,
  className,
  optionsWidth,
  disabled = false,
  ariaLabel,
  placeholder = "Choose an option",
}: {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  groups: readonly { label?: string; options: readonly DropdownOption[] }[];
  className?: string;
  optionsWidth?: CSSProperties["width"];
  disabled?: boolean;
  ariaLabel?: string;
  placeholder?: string | undefined;
}) {
  const selected = groups
    .flatMap((group) => group.options)
    .find((option) => option.value === value);

  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        title={selected?.label ?? placeholder}
        className={cn(
          "h-8 w-44 max-w-full gap-1 rounded-2xl border-border/70 bg-card/80 px-2.5 py-0 text-left text-xs font-medium tracking-normal normal-case shadow-sm backdrop-blur-sm hover:bg-accent/60 [&>svg]:shrink-0",
          selected?.tint,
          className,
        )}
      >
        <SelectValue placeholder={placeholder}>
          {selected && <span className={selected.color}>{selected.label}</span>}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        align="center"
        style={{ width: optionsWidth }}
        className="max-h-[min(16rem,var(--radix-select-content-available-height))] w-50 min-w-0 max-w-[min(var(--radix-select-content-available-width),calc(100vw-2rem))] rounded-3xl border-border/70 bg-card/95 p-1 [&_[data-radix-select-viewport]]:min-w-0"
      >
        {groups.map((group) => (
          <SelectGroup key={group.label ?? "options"} className="space-y-1">
            {group.label && (
              <SelectLabel className="px-2 pt-2 pb-0.5 text-[9px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                {group.label}
              </SelectLabel>
            )}
            {group.options.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                disabled={option.disabled ?? false}
                textValue={option.label}
                className={cn(
                  "cursor-pointer rounded-2xl border border-border/60 bg-card/60 py-2 pr-7 text-[11px] font-semibold focus:bg-accent/60",
                  option.tint,
                )}
              >
                <span className={option.color}>{option.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
