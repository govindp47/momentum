import { Check, ChevronsUpDown, Search, Table2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DatabaseTable } from "@/types/developer";

import { inspectionAccent } from "../inspection-ui";

export function TablePicker({
  active,
  tables,
  onSelect,
}: {
  active: string;
  tables: DatabaseTable[];
  onSelect: (table: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const matches = tables.filter(({ name }) =>
    name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`Find a table. Selected table: ${active}`}
          className="h-9 max-w-full min-w-0 justify-between rounded-2xl bg-background/65"
        >
          <Table2 aria-hidden="true" className={inspectionAccent} />
          <span className="min-w-0 truncate font-mono font-semibold">{active}</span>
          <ChevronsUpDown aria-hidden="true"/>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        aria-label="Choose a database table"
        className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-2"
      >
        <div className="relative">
          <Search
            aria-hidden="true"
            className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search table names"
            placeholder="Search table names…"
            className="rounded-xl pl-8 text-sm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
          {matches.map((table) => (
            <li key={table.name}>
              <Button
                variant="ghost"
                size="sm"
                aria-current={table.name === active ? "true" : undefined}
                className={cn(
                  "h-auto min-h-8 w-full justify-start rounded-xl px-2 whitespace-normal",
                  table.name === active && "bg-teal-500/10 " + inspectionAccent,
                )}
                onClick={() => {
                  onSelect(table.name);
                  setOpen(false);
                  setSearch("");
                }}
              >
                <span className="min-w-0 flex-1 text-left font-mono wrap-anywhere">
                  {table.name}
                </span>
                {table.name === active ? (
                  <Check aria-hidden="true" />
                ) : (
                  <span className="text-[10px] text-muted-foreground">
                    {table.column_count}
                  </span>
                )}
              </Button>
            </li>
          ))}
        </ul>
        {!matches.length && (
          <p role="status" className="px-2 py-2 text-xs text-muted-foreground">
            No matching tables.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
