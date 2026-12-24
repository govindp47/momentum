import { Move, Network } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import type { useDatabaseRecords } from "@/hooks/queries/use-developer-inspection";
import { cn } from "@/lib/utils";
import type { DatabaseCatalog, DatabaseTable } from "@/types/developer";

import { inspectionPanel } from "../inspection-ui";
import { SchemaCanvas } from "./schema-canvas";
import { buildSchemaGraph } from "./schema-layout";
import { TableInspector } from "./table-inspector";
import { TablePicker } from "./table-picker";

export function VaultSchema({
  catalog,
  table,
  records,
  onSelect,
  onRecords,
}: {
  catalog: DatabaseCatalog;
  table: DatabaseTable;
  records: ReturnType<typeof useDatabaseRecords>;
  onSelect: (table: string) => void;
  onRecords: () => void;
}) {
  const [focusRevision, setFocusRevision] = useState(0);
  const graph = useMemo(() => buildSchemaGraph(catalog), [catalog]);
  const jump = useCallback(
    (name: string) => {
      onSelect(name);
      setFocusRevision((current) => current + 1);
    },
    [onSelect],
  );

  return (
    <div className="space-y-3">
      <section
        aria-label="Schema map"
        className={cn(inspectionPanel, "schema-map overflow-hidden")}
      >
        <div className="flex items-center justify-between gap-3 p-3 sm:px-4">
          <h3 className="flex items-center gap-2 text-sm font-bold tracking-tight">
            <Network aria-hidden="true" className="size-4 text-(--map-ink)" />
            Relationship map
          </h3>
          <div className="min-w-0 max-w-[55%]">
            <TablePicker
              active={table.name}
              tables={catalog.tables}
              onSelect={jump}
            />
          </div>
        </div>
        <SchemaCanvas
          graph={graph}
          selected={table.name}
          focusRevision={focusRevision}
          onSelect={jump}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-3 text-[11px] text-muted-foreground sm:px-4">
          <p id="vault-map-help" className="flex items-center gap-2">
            <Move aria-hidden="true" className="size-3.5 text-(--map-ink)" />
            Drag to pan · Scroll or pinch to zoom
            <span className="sr-only">
              {" "}
              Select a table to center it. Use arrows to pan, plus and minus to
              zoom, and Home to fit all tables.
            </span>
          </p>
          <div
            className="flex flex-wrap gap-x-3 gap-y-1"
            aria-label="Relationship colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-0.5 w-4 rounded-full bg-(--map-outgoing)"
              />{" "}
              Outgoing
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-0.5 w-4 rounded-full bg-(--map-incoming)"
              />{" "}
              Incoming
            </span>
          </div>
        </div>
      </section>
      <TableInspector
        catalog={catalog}
        table={table}
        records={records}
        onRecords={onRecords}
      />
    </div>
  );
}
