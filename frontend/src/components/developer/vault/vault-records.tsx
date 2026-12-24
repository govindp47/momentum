import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  KeyRound,
  Network,
  Table2,
  X,
} from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { useDatabaseRecords } from "@/hooks/queries/use-developer-inspection";
import { cn } from "@/lib/utils";
import type {
  DatabaseCatalog,
  DatabaseCell,
  DatabaseColumn,
  DatabaseRecordPage,
  DatabaseTable,
} from "@/types/developer";

import {
  InspectionLoading,
  InspectionMessage,
  inspectionAccent,
  inspectionPanel,
} from "../inspection-ui";
import { TablePicker } from "./table-picker";
import { TableSummary } from "./table-summary";

function cellLabel(cell: DatabaseCell): string {
  if (cell.kind === "protected") return "Protected";
  if (cell.kind === "null") return "NULL";
  if (cell.kind === "blob")
    return cell.value ? `BLOB · ${cell.value.slice(0, 24)}` : "Empty BLOB";
  return cell.value === "" ? '""' : (cell.value ?? "");
}

type CellPosition = [row: number, column: number];

function ColumnPicker({
  columns,
  hidden,
  onChange,
}: {
  columns: DatabaseColumn[];
  hidden: Set<string>;
  onChange: (hidden: Set<string>) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 rounded-2xl bg-background/65"
        >
          <Columns3 aria-hidden="true" /> Columns
          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
            {columns.length - hidden.size}/{columns.length}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        aria-label="Visible record columns"
        className="w-56 rounded-2xl p-2"
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold">Visible columns</span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 rounded-lg px-2"
            disabled={!hidden.size}
            onClick={() => onChange(new Set())}
          >
            Show all
          </Button>
        </div>
        <div className="mt-1 max-h-56 space-y-0.5 overflow-y-auto">
          {columns.map((column) => {
            const visible = !hidden.has(column.name);
            return (
              <label
                key={column.name}
                className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 font-mono text-xs hover:bg-accent/50"
              >
                <input
                  type="checkbox"
                  className="size-3.5 shrink-0 accent-teal-600"
                  checked={visible}
                  disabled={visible && columns.length - hidden.size === 1}
                  onChange={() => {
                    const next = new Set(hidden);
                    if (visible) next.add(column.name);
                    else next.delete(column.name);
                    onChange(next);
                  }}
                />
                <span className="min-w-0 wrap-anywhere">{column.name}</span>
              </label>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RecordGrid({
  page,
  foreignColumns,
  hidden,
}: {
  page: DatabaseRecordPage;
  foreignColumns: Set<string>;
  hidden: Set<string>;
}) {
  const grid = useRef<HTMLTableElement>(null);
  const [focused, setFocused] = useState<CellPosition>([0, 0]);
  const [selected, setSelected] = useState<CellPosition | null>(null);
  const columns = page.columns.flatMap((column, index) =>
    hidden.has(column.name) ? [] : [{ column, index }],
  );
  const row = selected?.[0] ?? -1;
  const col = selected?.[1] ?? -1;
  const activeColumn = columns[col];
  const cell = activeColumn ? page.rows[row]?.[activeColumn.index] : undefined;
  const column = activeColumn?.column;
  const tabRow = Math.min(focused[0] ?? 0, page.rows.length - 1);
  const tabCol = Math.min(focused[1] ?? 0, columns.length - 1);

  function move(event: KeyboardEvent, row: number, col: number) {
    const offsets = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    if (
      !Object.hasOwn(offsets, event.key) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const [dy = 0, dx = 0] = offsets[event.key as keyof typeof offsets];
    const next = grid.current?.querySelector<HTMLButtonElement>(
      `[data-cell="${row + dy}:${col + dx}"]`,
    );
    event.preventDefault();
    next?.focus();
  }

  return (
    <>
      {cell && column && (
        <div className="mx-3 my-3 overflow-hidden rounded-xl border border-teal-500/25 bg-background/65 sm:mx-4">
          <div className="flex items-center gap-2 border-b border-teal-500/20 px-3 py-2">
            <div className="min-w-0 flex-1 text-xs" aria-live="polite">
              <span className="font-semibold">Row {page.offset + row + 1}</span>
              <span className="mx-2 text-muted-foreground">›</span>
              <code
                className={cn("font-semibold wrap-anywhere", inspectionAccent)}
              >
                {column.name}
              </code>
              <span className="ml-2 text-[11px] text-muted-foreground">
                {cell.kind === "blob" ? "BLOB · Base64" : cell.kind}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 rounded-lg"
              aria-label="Close cell inspector"
              onClick={() => {
                grid.current
                  ?.querySelector<HTMLButtonElement>(
                    `[data-cell="${row}:${col}"]`,
                  )
                  ?.focus();
                setSelected(null);
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <pre
            className="max-h-44 overflow-auto px-3 py-2.5 font-mono text-xs whitespace-pre-wrap wrap-anywhere"
            tabIndex={0}
            aria-label="Full cell value"
          >
            {cell.value || cellLabel(cell)}
          </pre>
        </div>
      )}
      <div className="max-h-[27rem] overflow-auto border-b border-border/70 bg-background/40">
        <table
          ref={grid}
          className="w-full border-separate border-spacing-0 text-left"
          aria-describedby="vault-cell-instructions"
        >
          <caption className="sr-only">{page.table.name} records</caption>
          <thead className="sticky top-0 z-20 bg-card">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-11 border-r border-b border-border bg-card px-2 text-center text-[10px] text-muted-foreground"
              >
                Row
              </th>
              {columns.map(({ column }, index) => (
                <th
                  key={column.name}
                  scope="col"
                  className={cn(
                    "min-w-32 border-r border-b border-border/70 px-3 py-2.5",
                    cell && index === col && "bg-teal-500/10",
                  )}
                >
                  <div className="flex items-center gap-1.5 font-mono text-xs font-semibold whitespace-nowrap">
                    {column.primary_key_position > 0 && (
                      <KeyRound
                        aria-label="Primary key"
                        className="size-3 text-amber-600 dark:text-amber-300"
                      />
                    )}
                    {column.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[10px] font-medium whitespace-nowrap text-muted-foreground">
                    {column.declared_type || "Untyped"}
                    {foreignColumns.has(column.name) && (
                      <span className={inspectionAccent} title="Foreign key">
                        FK
                      </span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {page.rows.map((values, rowIndex) => (
              <tr
                key={page.offset + rowIndex}
                className="odd:bg-card/45 hover:bg-teal-500/5"
              >
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-r border-b border-border/70 bg-card px-2 text-center font-mono text-[10px] font-medium text-muted-foreground tabular-nums"
                >
                  {page.offset + rowIndex + 1}
                </th>
                {columns.map(({ column: field, index }, colIndex) => {
                  const value = values[index];
                  const active = row === rowIndex && col === colIndex;
                  return (
                    <td
                      key={field.name}
                      className="max-w-64 border-r border-b border-border/50 p-0"
                    >
                      {value && (
                        <button
                          type="button"
                          data-cell={`${rowIndex}:${colIndex}`}
                          tabIndex={
                            tabRow === rowIndex && tabCol === colIndex ? 0 : -1
                          }
                          aria-pressed={active}
                          onFocus={() => setFocused([rowIndex, colIndex])}
                          onKeyDown={(event) => move(event, rowIndex, colIndex)}
                          onClick={() =>
                            setSelected(active ? null : [rowIndex, colIndex])
                          }
                          className={cn(
                            "block h-9 w-full max-w-64 cursor-pointer scroll-mt-16 scroll-ml-12 truncate px-3 text-left font-mono text-[11px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500",
                            active
                              ? "bg-teal-500/15 " + inspectionAccent
                              : "hover:bg-teal-500/10",
                            (value.kind === "null" ||
                              value.kind === "protected") &&
                              "text-muted-foreground",
                          )}
                        >
                          {cellLabel(value)}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function VaultRecords({
  catalog,
  table,
  records,
  offset,
  pageSize,
  onSelect,
  onPage,
  onMap,
}: {
  catalog: DatabaseCatalog;
  table: DatabaseTable;
  records: ReturnType<typeof useDatabaseRecords>;
  offset: number;
  pageSize: number;
  onSelect: (table: string) => void;
  onPage: (offset: number) => void;
  onMap: () => void;
}) {
  const page = records.isError ? undefined : records.data;
  const [columnSelection, setColumnSelection] = useState<{
    table: string;
    hidden: Set<string>;
  }>({ table: "", hidden: new Set() });
  const hidden = new Set(
    columnSelection.table === table.name
      ? page?.columns
          .filter((column) => columnSelection.hidden.has(column.name))
          .map((column) => column.name)
      : [],
  );
  if (hidden.size === page?.columns.length) hidden.clear();
  const lastOffset = page
    ? Math.max(0, Math.floor((page.total - 1) / pageSize) * pageSize)
    : 0;
  const foreignColumns = new Set(
    catalog.foreign_keys
      .filter((fk) => fk.source_table === table.name)
      .flatMap((fk) => fk.columns.map((column) => column.source_column)),
  );

  return (
    <section
      aria-label="Table records"
      className={cn(inspectionPanel, "overflow-hidden")}
    >
      <div className="flex items-center justify-between gap-3 p-3 sm:px-4">
        <h3 className="flex items-center gap-2 text-sm font-bold tracking-tight">
          <Table2
            aria-hidden="true"
            className={cn("size-4 shrink-0", inspectionAccent)}
          />
          Table records
        </h3>
        <div className="min-w-0 max-w-[55%]">
          <TablePicker
            active={table.name}
            tables={catalog.tables}
            onSelect={onSelect}
          />
        </div>
      </div>
      <TableSummary table={table} total={page?.total}>
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={onMap}
          className={cn("h-8 px-0", inspectionAccent)}
        >
          <Network aria-hidden="true" /> Show on map
        </Button>
        {page && page.columns.length > 1 && (
          <ColumnPicker
            columns={page.columns}
            hidden={hidden}
            onChange={(next) =>
              setColumnSelection({ table: table.name, hidden: next })
            }
          />
        )}
      </TableSummary>
      {!!page?.rows.length && (
        <p id="vault-cell-instructions" className="sr-only">
          Use the arrow keys to move between cells. Press Enter to inspect a
          cell’s full value.
        </p>
      )}
      {records.isPending ? (
        <div className="p-3 sm:px-4">
          <InspectionLoading label="Reading records" />
        </div>
      ) : records.isError ? (
        <div className="p-3 sm:px-4">
          <InspectionMessage onRetry={() => void records.refetch()}>
            This table couldn’t be read.
          </InspectionMessage>
        </div>
      ) : (
        page && (
          <>
            {page.rows.length ? (
              <RecordGrid
                key={JSON.stringify([table.name, offset, ...hidden])}
                page={page}
                foreignColumns={foreignColumns}
                hidden={hidden}
              />
            ) : (
              <div className="px-3 pt-3 sm:px-4">
                <InspectionMessage>
                  {page.total === 0
                    ? "This table has no records yet."
                    : "This page is empty after the latest sync."}
                </InspectionMessage>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-4">
              <span
                role="status"
                className="text-xs text-muted-foreground tabular-nums"
              >
                {page.rows.length
                  ? `${page.offset + 1}–${page.offset + page.rows.length} of ${page.total} records`
                  : `${page.total} records`}
              </span>
              {(offset > 0 || page.total > pageSize) && (
                <div aria-label="Record pages" className="flex gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-2xl"
                    disabled={offset === 0}
                    onClick={() =>
                      onPage(Math.min(lastOffset, offset - pageSize))
                    }
                  >
                    <ChevronLeft aria-hidden="true" /> Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-2xl"
                    disabled={offset >= lastOffset}
                    onClick={() => onPage(offset + pageSize)}
                  >
                    Next <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          </>
        )
      )}
    </section>
  );
}
