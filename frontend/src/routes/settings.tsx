import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/app-shell";
import { SettingsPage } from "@/components/settings/settings-page";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings · Momentum" },
      {
        name: "description",
        content:
          "Manage your Momentum appearance, owner profile, session, and data exports.",
      },
    ],
  }),
  component: SettingsRoute,
});

function SettingsRoute() {
  return (
    <AppShell subApp="settings">
      <SettingsPage />
    </AppShell>
  );
}
