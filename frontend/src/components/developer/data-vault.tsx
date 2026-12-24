import { Database, Network, Table2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  useDatabaseCatalog,
  useDatabaseRecords,
} from "@/hooks/queries/use-developer-inspection";

import {
  InspectionHeader,
  InspectionLoading,
  InspectionMessage,
} from "./inspection-ui";
import { buildSchemaGraph } from "./vault/schema-layout";
import { VaultRecords } from "./vault/vault-records";
import { VaultSchema } from "./vault/vault-schema";

const PAGE_SIZE = 12;

export function DataVault() {
  const catalog = useDatabaseCatalog();
  const [view, setView] = useState("records");
  const recordsTab = useRef<HTMLButtonElement>(null);
  const mapTab = useRef<HTMLButtonElement>(null);

  function switchView(next: "records" | "map") {
    if (next === "map" && !selection.table && tableName) selectTable(tableName);
    setView(next);
    requestAnimationFrame(() =>
      (next === "map" ? mapTab : recordsTab).current?.focus(),
    );
  }

  const [selection, setSelection] = useState({ table: "", offset: 0 });
  const data = catalog.isError ? undefined : catalog.data;
  const tables = data?.tables ?? [];
  const table =
    tables.find((item) => item.name === selection.table) ?? tables[0];
  const tableName = table?.name ?? "";
  const offset = tableName === selection.table ? selection.offset : 0;
  const records = useDatabaseRecords(
    tableName,
    view === "records" ? offset : 0,
    view === "records" ? PAGE_SIZE : 1,
  );

  const selectTable = useCallback((name: string) => {
    setSelection({ table: name, offset: 0 });
  }, []);

  function refresh() {
    void catalog.refetch();
    if (table) void records.refetch();
  }

  return (
    <Tabs
      value={view}
      onValueChange={(value) => {
        if (value === "map" && !selection.table && data?.key_columns) {
          selectTable(buildSchemaGraph(data).home);
        }
        setView(value);
      }}
      className="space-y-4"
    >
      <InspectionHeader
        icon={Database}
        title="Data Vault"
        description="Follow SQLite’s declared foreign keys, inspect the schema, and open individual records."
        views={[
          { value: "records", label: "Records", icon: Table2, ref: recordsTab },
          { value: "map", label: "Schema map", icon: Network, ref: mapTab },
        ]}
        statistics={
          data && [
            { label: "tables", value: tables.length },
            { label: "foreign keys", value: data.foreign_keys.length },
            { label: "access", value: "Read only" },
          ]
        }
        refreshing={catalog.isFetching || records.isFetching}
        onRefresh={refresh}
      />
      {!data || !table ? (
        <TabsContent value={view} className="mt-0">
          {catalog.isPending ? (
            <InspectionLoading label="Discovering the database" />
          ) : catalog.isError ? (
            <InspectionMessage onRetry={() => void catalog.refetch()}>
              The database catalog couldn’t load.
            </InspectionMessage>
          ) : (
            <InspectionMessage>
              SQLite has no tables to inspect.
            </InspectionMessage>
          )}
        </TabsContent>
      ) : (
        <>
          <TabsContent value="records" className="mt-0">
            <VaultRecords
              catalog={data}
              table={table}
              records={records}
              offset={offset}
              pageSize={PAGE_SIZE}
              onSelect={selectTable}
              onPage={(next) =>
                setSelection({ table: table.name, offset: next })
              }
              onMap={() => switchView("map")}
            />
          </TabsContent>
          <TabsContent value="map" className="mt-0">
            {data.key_columns ? (
              <VaultSchema
                catalog={data}
                table={table}
                records={records}
                onSelect={selectTable}
                onRecords={() => switchView("records")}
              />
            ) : (
              <InspectionMessage onRetry={() => void catalog.refetch()}>
                The running backend needs to be restarted to provide schema map
                key details.
              </InspectionMessage>
            )}
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}
