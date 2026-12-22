import type { ComponentProps } from "react";
import { AppIcon } from "@/components/ui/app-icon";
import { MOMENTS_THEME } from "@/lib/moments-theme";
import { cn } from "@/lib/utils";

/** Shared currency glyph, color, and number treatment for every Moments amount. */
export function MomentsAmount({
  amount,
  showIcon = true,
  signDisplay = "auto",
  className,
  ...props
}: Omit<ComponentProps<"span">, "children"> & {
  amount: number;
  showIcon?: boolean;
  signDisplay?: Intl.NumberFormatOptions["signDisplay"];
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-extrabold tabular-nums",
        MOMENTS_THEME.foreground,
        className,
      )}
      {...props}
    >
      {showIcon && <AppIcon name="moments" className="size-[1.15em]" />}
      <span>{amount.toLocaleString(undefined, { signDisplay })}</span>
    </span>
  );
}
