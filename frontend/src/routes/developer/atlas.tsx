import { createFileRoute } from "@tanstack/react-router";

import { RouteAtlas } from "@/components/developer/route-atlas";

export const Route = createFileRoute("/developer/atlas")({
  head: () => ({
    meta: [
      { title: "Route Atlas · Control Room" },
      {
        name: "description",
        content: "Explore Momentum’s HTTP operations and their contracts.",
      },
    ],
  }),
  component: RouteAtlas,
});
