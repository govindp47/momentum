import { Database, Table2 } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { useDatabaseRecords } from "@/hooks/queries/use-developer-inspection";
import { cn } from "@/lib/utils";
import type {
  DatabaseCatalog,
  DatabaseForeignKey,
  DatabaseRecordPage,
  DatabaseTable,
} from "@/types/developer";

import {
  InspectionLoading,
  InspectionMessage,
  inspectionAccent,
  inspectionPanel,
} from "../inspection-ui";
import { sqliteIdentifier } from "./schema-layout";
import { TableSummary } from "./table-summary";

const triggerStyle =
  "h-8 gap-1.5 rounded-xl px-2.5 text-xs data-[state=active]:bg-teal-500/10 data-[state=active]:text-teal-700 data-[state=active]:shadow-none dark:data-[state=active]:text-teal-300";
const emptyStyle = "px-3 py-5 text-xs text-muted-foreground sm:px-4";

function Columns({ columns }: Pick<DatabaseRecordPage, "columns">) {
  if (!columns.length)
    return <p className={emptyStyle}>No columns available.</p>;

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Column definitions"
      className="max-h-80 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500"
    >
      <table className="w-full table-fixed border-separate border-spacing-0 text-left text-xs">
        <thead className="sticky top-0 z-10 bg-card text-[11px] text-muted-foreground">
          <tr>
            <th
              scope="col"
              className="w-[38%] border-b border-border/70 px-3 py-2 font-medium sm:px-4"
            >
              Column
            </th>
            <th
              scope="col"
              className="w-[22%] border-b border-border/70 py-2 pr-2 font-medium sm:w-[18%]"
            >
              Type
            </th>
            <th
              scope="col"
              className="border-b border-border/70 py-2 pr-3 font-medium sm:pr-4"
            >
              Constraints and defaults
            </th>
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => {
            const details = [
              column.not_null && "NOT NULL",
              column.visibility > 1 && "Generated",
              column.visibility === 1 && "Hidden",
              column.protected && "Protected",
            ].filter((detail) => typeof detail === "string");
            return (
              <tr key={column.name} className="align-top odd:bg-background/40">
                <th
                  scope="row"
                  className="border-b border-border/50 px-3 py-2.5 font-mono font-semibold wrap-anywhere sm:px-4"
                >
                  {column.name}
                </th>
                <td className="border-b border-border/50 py-2.5 pr-2 font-mono text-[11px] wrap-anywhere text-muted-foreground">
                  {column.declared_type || "Untyped"}
                </td>
                <td className="border-b border-border/50 py-2.5 pr-3 text-[11px] wrap-anywhere text-muted-foreground sm:pr-4">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    {column.primary_key_position > 0 && (
                      <span
                        aria-label={`Primary key position ${column.primary_key_position}`}
                        className="rounded-sm bg-amber-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-300"
                      >
                        PK {column.primary_key_position}
                      </span>
                    )}
                    {details.map((detail) => (
                      <span key={detail}>{detail}</span>
                    ))}
                    {column.default_sql !== null && (
                      <span>
                        Default{" "}
                        <code className="wrap-anywhere">
                          {column.default_sql}
                        </code>
                      </span>
                    )}
                    {!column.primary_key_position &&
                      !details.length &&
                      column.default_sql === null &&
                      "—"}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Indexes({ indexes }: Pick<DatabaseRecordPage, "indexes">) {
  if (!indexes.length)
    return <p className={emptyStyle}>No indexes on this table.</p>;

  return (
    <ul className="divide-y divide-border/65">
      {indexes.map((index) => (
        <li
          key={index.name}
          className="grid gap-2 px-3 py-3 text-xs sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:items-start sm:gap-4 sm:px-4"
        >
          <div className="min-w-0">
            <code className="font-semibold wrap-anywhere">{index.name}</code>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {[
                index.unique ? "Unique" : "Non-unique",
                index.partial && "Partial",
                index.origin === "pk" && "Primary key",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <ol
            aria-label="Indexed fields in order"
            className="flex min-w-0 flex-wrap gap-1.5"
          >
            {index.columns.map((name, position) => (
              <li
                key={position}
                className="max-w-full rounded-md border border-border/70 bg-background/55 px-2 py-1 font-mono text-[11px] wrap-anywhere"
              >
                {name ?? "expression"}
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ul>
  );
}

function ForeignKeyRules({
  rules,
  tableName,
  catalog,
}: {
  rules: DatabaseForeignKey[];
  tableName: string;
  catalog: DatabaseCatalog;
}) {
  if (!rules.length)
    return <p className={emptyStyle}>No foreign keys involve this table.</p>;

  const tableId = sqliteIdentifier(tableName);
  const known = new Set(
    catalog.tables.map(({ name }) => sqliteIdentifier(name)),
  );

  return (
    <ul className="divide-y divide-border/65">
      {rules.map((rule) => {
        const source = sqliteIdentifier(rule.source_table);
        const target = sqliteIdentifier(rule.target_table);
        const direction =
          source === target
            ? "Self-reference"
            : source === tableId
              ? "Outgoing"
              : "Incoming";

        return (
          <li
            key={JSON.stringify([rule.source_table, rule.id])}
            className="grid gap-2.5 px-3 py-3 text-xs sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:items-start sm:gap-4 sm:px-4"
          >
            <div className="min-w-0">
              <p
                className={cn(
                  "mb-1.5 text-[11px] font-semibold",
                  direction === "Incoming"
                    ? "text-violet-700 dark:text-violet-300"
                    : inspectionAccent,
                )}
              >
                {direction}
                {(!known.has(source) || !known.has(target)) &&
                  " · Table unavailable"}
              </p>
              <ul className="space-y-1">
                {rule.columns.map(
                  ({ source_column, target_column }, position) => (
                    <li
                      key={position}
                      className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5"
                    >
                      <code className="font-semibold wrap-anywhere">
                        {rule.source_table}.{source_column}
                      </code>
                      <span
                        aria-label="references"
                        className="text-muted-foreground"
                      >
                        →
                      </span>
                      <code className="wrap-anywhere">
                        {rule.target_table}.{target_column ?? "primary key"}
                      </code>
                    </li>
                  ),
                )}
              </ul>
            </div>
            <dl className="flex flex-wrap gap-x-4 gap-y-1.5">
              <div className="flex flex-wrap items-baseline gap-1.5">
                <dt className="text-muted-foreground">On delete</dt>
                <dd className="font-mono text-[11px]">{rule.on_delete}</dd>
              </div>
              <div className="flex flex-wrap items-baseline gap-1.5">
                <dt className="text-muted-foreground">On update</dt>
                <dd className="font-mono text-[11px]">{rule.on_update}</dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

export function TableInspector({
  catalog,
  table,
  records,
  onRecords,
}: {
  catalog: DatabaseCatalog;
  table: DatabaseTable;
  records: ReturnType<typeof useDatabaseRecords>;
  onRecords: () => void;
}) {
  const heading = useId();
  const tableId = sqliteIdentifier(table.name);
  const rules = catalog.foreign_keys.filter(
    (key) =>
      sqliteIdentifier(key.source_table) === tableId ||
      sqliteIdentifier(key.target_table) === tableId,
  );
  const page = records.isError ? undefined : records.data;
  return (
    <section
      aria-labelledby={heading}
      className={cn(inspectionPanel, "overflow-hidden")}
    >
      <div className="flex items-center justify-between gap-3 p-3 sm:px-4">
        <h3
          id={heading}
          className="flex items-center gap-2 text-sm font-bold tracking-tight"
        >
          <Database
            aria-hidden="true"
            className={cn("size-4 shrink-0", inspectionAccent)}
          />
          Table definition
        </h3>
        <Button
          type="button"
          size="sm"
          variant="link"
          className={cn("px-0", inspectionAccent)}
          onClick={onRecords}
        >
          <Table2 aria-hidden="true" /> View records
        </Button>
      </div>
      <Tabs defaultValue="columns">
        <TableSummary table={table} total={page?.total}>
          <TabsList
            aria-label="Table definition views"
            className="h-auto max-w-full flex-wrap gap-0.5 rounded-2xl border border-border/70 bg-card/80 p-0.5"
          >
            <TabsTrigger value="columns" className={triggerStyle}>
              Columns{" "}
              <span className="font-mono text-[10px] tabular-nums">
                {page?.columns.length ?? table.column_count}
              </span>
            </TabsTrigger>
            <TabsTrigger value="indexes" className={triggerStyle}>
              Indexes{" "}
              {page && (
                <span className="font-mono text-[10px] tabular-nums">
                  {page.indexes.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="rules" className={triggerStyle}>
              FK rules{" "}
              <span className="font-mono text-[10px] tabular-nums">
                {rules.length}
              </span>
            </TabsTrigger>
          </TabsList>
        </TableSummary>
        <TabsContent value="columns" className="mt-0">
          {page ? (
            <Columns columns={page.columns} />
          ) : (
            <DefinitionStatus records={records} />
          )}
        </TabsContent>
        <TabsContent value="indexes" className="mt-0">
          {page ? (
            <Indexes indexes={page.indexes} />
          ) : (
            <DefinitionStatus records={records} />
          )}
        </TabsContent>
        <TabsContent value="rules" className="mt-0">
          <ForeignKeyRules
            rules={rules}
            tableName={table.name}
            catalog={catalog}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function DefinitionStatus({
  records,
}: {
  records: ReturnType<typeof useDatabaseRecords>;
}) {
  return (
    <div className="p-3 sm:px-4">
      {records.isError ? (
        <InspectionMessage onRetry={() => void records.refetch()}>
          This table definition couldn’t be read.
        </InspectionMessage>
      ) : (
        <InspectionLoading label="Reading table definition" />
      )}
    </div>
  );
}
