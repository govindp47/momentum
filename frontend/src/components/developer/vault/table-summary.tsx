import type { ReactNode } from "react";

import type { DatabaseTable } from "@/types/developer";

export function TableSummary({
  table,
  total,
  children,
}: {
  table: DatabaseTable;
  total: number | undefined;
  children: ReactNode;
}) {
  const details = [
    table.kind === "table" ? "SQLite table" : table.kind,
    table.strict && "Strict",
    table.without_rowid && "Without rowid",
    total !== undefined && `${total} ${total === 1 ? "record" : "records"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-teal-500/20 bg-teal-500/4 px-3 py-2 sm:px-4">
      <div className="min-w-0 flex-[1_1_10rem]">
        <p className="font-mono text-sm font-bold wrap-anywhere">
          {table.name}
        </p>
        <p className="text-[11px] text-muted-foreground">{details}</p>
      </div>
      <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
        {children}
      </div>
    </div>
  );
}
