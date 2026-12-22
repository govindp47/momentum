import { Footprints } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";

export const Route = createFileRoute("/stride/today")({
  head: () => ({
    meta: [
      { title: "Today — Stride" },
      {
        name: "description",
        content:
          "See your active journeys, recent momentum, milestones, and daily progress in Stride.",
      },
    ],
  }),
  component: StrideTodayPage,
});

function StrideTodayPage() {
  const now = new Date();
  const dayName = now.toLocaleDateString(undefined, { weekday: "long" });
  const dateName = now.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
  });

  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-7 pb-12 md:space-y-8">
        {/* ── Page introduction ───────────────────────────────────────── */}
        <StridePageIntro
          icon={Footprints}
          eyebrow={`${dayName.toUpperCase()} · ${dateName.toUpperCase()}`}
          title="Keep moving forward."
          description="Your journeys are moving. Keep the rhythm going today."
        />
      </div>
    </AppShell>
  );
}
