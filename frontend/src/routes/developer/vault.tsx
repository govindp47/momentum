import { createFileRoute } from "@tanstack/react-router";

import { DataVault } from "@/components/developer/data-vault";

export const Route = createFileRoute("/developer/vault")({
  head: () => ({
    meta: [
      { title: "Data Vault · Control Room" },
      {
        name: "description",
        content:
          "Inspect Momentum’s SQLite schema, relationships, and records.",
      },
    ],
  }),
  component: DataVault,
});
