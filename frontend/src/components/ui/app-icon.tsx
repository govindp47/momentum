import { Coins, type LucideProps } from "lucide-react";
import { APPLICATION_IDENTITIES } from "@/components/application-identity";
import { MOMENTS_THEME } from "@/lib/moments-theme";
import { cn } from "@/lib/utils";

/**
 * Shared icon vocabulary. Application glyphs and colors follow their existing
 * identities; add other recurring product icons here instead of at each usage.
 */
const iconDesigns = {
  ...APPLICATION_IDENTITIES,
  moments: {
    label: "Moments",
    icon: Coins,
    theme: MOMENTS_THEME,
  },
} as const;

export type AppIconName = keyof typeof iconDesigns;

export function AppIcon({
  name,
  className,
  "aria-label": ariaLabel,
  ...props
}: Omit<LucideProps, "name"> & { name: AppIconName }) {
  const design = iconDesigns[name];
  const Icon = design.icon;

  return (
    <Icon
      strokeWidth={1.9}
      aria-hidden={ariaLabel ? undefined : true}
      aria-label={ariaLabel}
      role={ariaLabel ? "img" : undefined}
      className={cn("size-4 shrink-0", design.theme.foreground, className)}
      {...props}
    />
  );
}
