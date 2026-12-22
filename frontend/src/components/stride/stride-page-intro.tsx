import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** A quiet wayfinding margin for Stride's page introductions. */
export function StridePageIntro({
  eyebrow,
  title,
  description,
  icon: Icon,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <header className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex min-w-0 gap-3">
        <div
          aria-hidden="true"
          className="flex w-4 shrink-0 flex-col items-center pt-0.5 text-violet-600/70 dark:text-violet-400/70"
        >
          <Icon className="size-3.5 shrink-0" strokeWidth={1.6} />
          <span className="my-1.5 min-h-3 w-px flex-1 border-l border-dashed border-violet-500/20 dark:border-violet-400/25" />
          <span className="mb-1 size-1 rotate-45 border border-current" />
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium text-secondary-accent">{eyebrow}</p>
          <h2 className="text-xl font-bold tracking-tight md:text-2xl">
            {title}
          </h2>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
      {action && <div className="ml-7 shrink-0 sm:ml-0">{action}</div>}
    </header>
  );
}
