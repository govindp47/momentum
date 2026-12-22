import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { momentsApi } from "@/api/moments";
import type { MomentPostingResponse } from "@/types/moments";

export const momentsKeys = {
  all: ["moments"] as const,
  balance: () => ["moments", "balance"] as const,
  history: (limit: number) => ["moments", "history", { limit }] as const,
  journeyTotals: () => ["moments", "journey-totals"] as const,
  stridePostings: () => ["moments", "stride-postings"] as const,
};

export function useMomentsBalance() {
  return useQuery({
    queryKey: momentsKeys.balance(),
    queryFn: () => momentsApi.getBalance(),
  });
}

export function useMomentsHistory(limit = 25) {
  return useInfiniteQuery({
    queryKey: momentsKeys.history(limit),
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => momentsApi.getHistory(limit, pageParam),
    getNextPageParam: (page) => page.next_before_id ?? undefined,
  });
}

async function* stridePostingPages(signal: AbortSignal) {
  let beforeId: number | null = null;
  do {
    signal.throwIfAborted();
    const page = await momentsApi.getHistory(200, beforeId);
    yield page.items.filter((posting) => posting.source_context === "stride");
    beforeId = page.next_before_id;
  } while (beforeId !== null);
}

export function useStrideMomentPostings() {
  return useQuery({
    queryKey: momentsKeys.stridePostings(),
    queryFn: async ({ signal }) => {
      const postings: MomentPostingResponse[] = [];
      for await (const page of stridePostingPages(signal)) {
        postings.push(...page);
      }
      return postings;
    },
  });
}

export function useJourneyMomentsEarned(journeyId: number) {
  return useQuery({
    queryKey: momentsKeys.journeyTotals(),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const totals: Record<string, number> = {};
      for await (const page of stridePostingPages(signal)) {
        for (const posting of page) {
          // Stride's entitlement keys keep the journey ID even after a source is deleted.
          const id = /^journey:(\d+):/.exec(posting.entitlement_key)?.[1];
          if (id) totals[id] = (totals[id] ?? 0) + posting.amount;
        }
      }
      return totals;
    },
    select: (totals) => totals[String(journeyId)] ?? 0,
  });
}
