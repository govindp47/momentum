import { ChartNoAxesCombined } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { StridePageIntro } from "@/components/stride/stride-page-intro";

export const Route = createFileRoute("/stride/insights")({
  head: () => ({
    meta: [
      { title: "Insights — Stride" },
      {
        name: "description",
        content:
          "Understand your consistency, pace, and progress trends in Stride.",
      },
    ],
  }),
  component: StrideInsightsPage,
});

function StrideInsightsPage() {
  return (
    <AppShell subApp="stride">
      <div className="mx-auto w-full max-w-5xl animate-fade-up space-y-7 pb-12 md:space-y-8">
        <StridePageIntro
          icon={ChartNoAxesCombined}
          eyebrow="PATTERNS, NOT PRESSURE"
          title="See how you’re moving."
          description="Progress becomes clearer when you step back and look at the pattern."
        />
      </div>
    </AppShell>
  );
}
