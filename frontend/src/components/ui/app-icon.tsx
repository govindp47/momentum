import coin from "@/assets/moments/coin.webp";
import settings from "@/assets/identities/settings.webp";
import type { ComponentProps } from "react";
import { APPLICATION_IDENTITIES } from "@/components/application-identity";
import { cn } from "@/lib/utils";

/**
 * Shared icon vocabulary. Application glyphs and colors follow their existing
 * identities; add other recurring product icons here instead of at each usage.
 */
export type AppIconName =
  keyof typeof APPLICATION_IDENTITIES | "moments" | "settings";

export function AppIcon({
  name,
  className,
  "aria-label": ariaLabel,
  ...props
}: Omit<ComponentProps<"img">, "name" | "src" | "alt"> & {
  name: AppIconName;
}) {
  const src =
    name === "moments"
      ? coin
      : name === "settings"
        ? settings
        : APPLICATION_IDENTITIES[name].icon;

  return (
    <img
      src={src}
      alt={ariaLabel ?? ""}
      aria-hidden={ariaLabel ? undefined : true}
      className={cn("inline-block size-4 shrink-0", className)}
      {...props}
    />
  );
}
