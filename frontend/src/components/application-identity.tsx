import { createLucideIcon, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/*
 * Filled glyphs adapted from https://github.com/phosphor-icons/core
 *
 * MIT License
 * Copyright (c) 2023 Phosphor Icons
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
function createApplicationGlyph(name: string, d: string) {
  return createLucideIcon(name, [
    [
      "path",
      {
        key: "glyph",
        d,
        fill: "currentColor",
        stroke: "none",
        // Fit Phosphor's 256-unit artwork to Lucide's 24-unit view box.
        transform: "scale(.09375)",
      },
    ],
  ]);
}

export type ApplicationId = "momentum" | "ledger" | "stride" | "developer";

type ApplicationTheme = {
  surface: string;
  border: string;
  foreground: string;
  gradient: string;
  glow: string;
  dot: string;
  hover: string;
};

type ApplicationIdentity = {
  label: string;
  description: string;
  badge: string;
  route: string;
  icon: LucideIcon;
  theme: ApplicationTheme;
};

/**
 * The single source of truth for application-level visual identities.
 * Feature and navigation icons remain local to the feature they describe.
 */
export const APPLICATION_IDENTITIES = {
  momentum: {
    label: "Momentum",
    description: "Your personal workspace",
    badge: "Core",
    route: "/",
    icon: createApplicationGlyph(
      "MomentumMark",
      "M101.85,191.14C97.34,201,82.29,224,40,224a8,8,0,0,1-8-8c0-42.29,23-57.34,32.86-61.85a8,8,0,0,1,6.64,14.56c-6.43,2.93-20.62,12.36-23.12,38.91,26.55-2.5,36-16.69,38.91-23.12a8,8,0,1,1,14.56,6.64Zm122-144a16,16,0,0,0-15-15c-12.58-.75-44.73.4-71.4,27.07h0L88,108.7A8,8,0,0,1,76.67,97.39l26.56-26.57A4,4,0,0,0,100.41,64H74.35A15.9,15.9,0,0,0,63,68.68L28.7,103a16,16,0,0,0,9.07,27.16l38.47,5.37,44.21,44.21,5.37,38.49a15.94,15.94,0,0,0,10.78,12.92,16.11,16.11,0,0,0,5.1.83A15.91,15.91,0,0,0,153,227.3L187.32,193A16,16,0,0,0,192,181.65V155.59a4,4,0,0,0-6.83-2.82l-26.57,26.56a8,8,0,0,1-11.71-.42,8.2,8.2,0,0,1,.6-11.1l49.27-49.27h0C223.45,91.86,224.6,59.71,223.85,47.12Z",
    ),
    theme: {
      surface: "bg-sky-500/10 dark:bg-sky-400/10",
      border: "border-sky-500/25 dark:border-sky-400/25",
      foreground: "text-sky-600 dark:text-sky-400",
      gradient:
        "from-blue-500/25 via-sky-400/10 to-cyan-300/20 dark:from-blue-400/25 dark:via-sky-400/10 dark:to-cyan-300/15",
      glow: "shadow-[0_8px_24px_-12px_color-mix(in_oklch,var(--color-sky-500)_55%,transparent)] dark:shadow-[0_8px_26px_-12px_color-mix(in_oklch,var(--color-sky-400)_65%,transparent)]",
      dot: "bg-cyan-500 dark:bg-cyan-300",
      hover:
        "hover:border-sky-500/25 hover:bg-sky-500/10 hover:text-sky-600 dark:hover:border-sky-400/25 dark:hover:bg-sky-400/10 dark:hover:text-sky-400",
    },
  },
  ledger: {
    label: "Ledger",
    description: "Your daily commitments",
    badge: "App",
    route: "/ledger/today",
    icon: createApplicationGlyph(
      "LedgerMark",
      "M232,48H168a32,32,0,0,0-32,32v87.73a8.17,8.17,0,0,1-7.47,8.25,8,8,0,0,1-8.53-8V80A32,32,0,0,0,88,48H24a8,8,0,0,0-8,8V200a8,8,0,0,0,8,8H96a24,24,0,0,1,24,23.94,7.9,7.9,0,0,0,5.12,7.55A8,8,0,0,0,136,232a24,24,0,0,1,24-24h72a8,8,0,0,0,8-8V56A8,8,0,0,0,232,48ZM208,168H168.27a8.17,8.17,0,0,1-8.25-7.47,8,8,0,0,1,8-8.53h39.73a8.17,8.17,0,0,1,8.25,7.47A8,8,0,0,1,208,168Zm0-32H168.27a8.17,8.17,0,0,1-8.25-7.47,8,8,0,0,1,8-8.53h39.73a8.17,8.17,0,0,1,8.25,7.47A8,8,0,0,1,208,136Zm0-32H168.27A8.17,8.17,0,0,1,160,96.53,8,8,0,0,1,168,88h39.73A8.17,8.17,0,0,1,216,95.47,8,8,0,0,1,208,104Z",
    ),
    theme: {
      surface: "bg-emerald-500/10 dark:bg-emerald-400/10",
      border: "border-emerald-500/25 dark:border-emerald-400/25",
      foreground: "text-emerald-600 dark:text-emerald-400",
      gradient:
        "from-emerald-500/25 via-teal-400/10 to-lime-300/20 dark:from-emerald-400/25 dark:via-teal-400/10 dark:to-lime-300/15",
      glow: "shadow-[0_8px_24px_-12px_color-mix(in_oklch,var(--color-emerald-500)_55%,transparent)] dark:shadow-[0_8px_26px_-12px_color-mix(in_oklch,var(--color-emerald-400)_65%,transparent)]",
      dot: "bg-teal-500 dark:bg-teal-300",
      hover:
        "hover:border-emerald-500/25 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:border-emerald-400/25 dark:hover:bg-emerald-400/10 dark:hover:text-emerald-400",
    },
  },
  stride: {
    label: "Stride",
    description: "Your long-term progress",
    badge: "App",
    route: "/stride/today",
    icon: createApplicationGlyph(
      "StrideMark",
      "M254.88,195.92l-54.56-92.08A15.87,15.87,0,0,0,186.55,96h0a15.85,15.85,0,0,0-13.76,7.84l-15.64,26.39a4,4,0,0,0,0,4.07l26.8,45.47a8.13,8.13,0,0,1-1.89,10.55,8,8,0,0,1-11.8-2.26L101.79,71.88a16,16,0,0,0-27.58,0L1.11,195.94a8,8,0,0,0,1,9.52A8.23,8.23,0,0,0,8.23,208H247.77a8.29,8.29,0,0,0,6.09-2.55A8,8,0,0,0,254.88,195.92ZM64.43,120,88,80l23.57,40ZM140,52a24,24,0,1,1,24,24A24,24,0,0,1,140,52Z",
    ),
    theme: {
      surface: "bg-violet-500/10 dark:bg-violet-400/10",
      border: "border-violet-500/25 dark:border-violet-400/25",
      foreground: "text-violet-600 dark:text-violet-400",
      gradient:
        "from-violet-500/25 via-fuchsia-400/10 to-purple-300/20 dark:from-violet-400/25 dark:via-fuchsia-400/10 dark:to-purple-300/15",
      glow: "shadow-[0_8px_24px_-12px_color-mix(in_oklch,var(--color-violet-500)_55%,transparent)] dark:shadow-[0_8px_26px_-12px_color-mix(in_oklch,var(--color-violet-400)_65%,transparent)]",
      dot: "bg-fuchsia-500 dark:bg-fuchsia-300",
      hover:
        "hover:border-violet-500/25 hover:bg-violet-500/10 hover:text-violet-600 dark:hover:border-violet-400/25 dark:hover:bg-violet-400/10 dark:hover:text-violet-400",
    },
  },
  developer: {
    label: "Errors & Logs",
    description: "Application diagnostics",
    badge: "Developer",
    route: "/developer/events",
    icon: createApplicationGlyph(
      "DiagnosticsMark",
      "M144,148a20,20,0,1,1-20-20A20,20,0,0,1,144,148Zm72-60V216a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V40A16,16,0,0,1,56,24h96a8,8,0,0,1,5.66,2.34l56,56A8,8,0,0,1,216,88Zm-50.34,90.34-11.2-11.19a36.05,36.05,0,1,0-11.31,11.31l11.19,11.2a8,8,0,0,0,11.32-11.32ZM196,88,152,44V88Z",
    ),
    theme: {
      surface: "bg-rose-500/10 dark:bg-rose-400/10",
      border: "border-rose-500/25 dark:border-rose-400/25",
      foreground: "text-rose-600 dark:text-rose-400",
      gradient:
        "from-rose-500/25 via-orange-400/10 to-amber-300/20 dark:from-rose-400/25 dark:via-orange-400/10 dark:to-amber-300/15",
      glow: "shadow-[0_8px_24px_-12px_color-mix(in_oklch,var(--color-rose-500)_55%,transparent)] dark:shadow-[0_8px_26px_-12px_color-mix(in_oklch,var(--color-rose-400)_65%,transparent)]",
      dot: "bg-orange-500 dark:bg-orange-300",
      hover:
        "hover:border-rose-500/25 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:border-rose-400/25 dark:hover:bg-rose-400/10 dark:hover:text-rose-400",
    },
  },
} as const satisfies Record<ApplicationId, ApplicationIdentity>;

const sizes = {
  xs: { frame: "h-8 w-8 rounded-2xl", icon: "h-4 w-4", dot: "h-1 w-1" },
  sm: {
    frame: "h-9 w-9 rounded-2xl",
    icon: "h-[17px] w-[17px]",
    dot: "h-1.5 w-1.5",
  },
  md: {
    frame: "h-10 w-10 rounded-3xl",
    icon: "h-5 w-5",
    dot: "h-1.5 w-1.5",
  },
  lg: {
    frame: "h-12 w-12 rounded-3xl",
    icon: "h-6 w-6",
    dot: "h-2 w-2",
  },
} as const;

export function ApplicationIcon({
  application,
  size = "md",
  className,
  iconClassName,
}: {
  application: ApplicationId;
  size?: keyof typeof sizes;
  className?: string;
  iconClassName?: string;
}) {
  const identity = APPLICATION_IDENTITIES[application];
  const Icon = identity.icon;
  const dimensions = sizes[size];

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative isolate flex shrink-0 items-center justify-center overflow-hidden border",
        dimensions.frame,
        identity.theme.surface,
        identity.theme.border,
        identity.theme.foreground,
        identity.theme.glow,
        className,
      )}
    >
      <span
        className={cn(
          "absolute inset-0 bg-gradient-to-br",
          identity.theme.gradient,
        )}
      />
      <span className="absolute -left-1/3 top-1/2 h-2/3 w-[160%] -translate-y-1/2 rotate-[-28deg] border-y border-current/10 bg-foreground/5" />
      <Icon
        strokeWidth={1.9}
        className={cn("relative z-10", dimensions.icon, iconClassName)}
      />
      <span
        className={cn(
          "absolute bottom-[12%] right-[12%] rounded-full ring-2 ring-card/70 dark:ring-background/70",
          dimensions.dot,
          identity.theme.dot,
        )}
      />
    </span>
  );
}
