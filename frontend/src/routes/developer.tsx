import { createFileRoute, Outlet } from "@tanstack/react-router";

import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/developer")({
  component: DeveloperLayout,
});

function DeveloperLayout() {
  return (
    <AppShell subApp="developer">
      <div className="mx-auto w-full min-w-0 max-w-5xl animate-fade-up pb-12">
        <Outlet />
      </div>
    </AppShell>
  );
}
