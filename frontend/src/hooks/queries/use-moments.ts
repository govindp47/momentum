import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { momentsApi } from "@/api/moments";
import { strideApi } from "@/api/stride";

export const momentsKeys = {
  all: ["moments"] as const,
  balance: () => ["moments", "balance"] as const,
  history: (limit: number) => ["moments", "history", { limit }] as const,
  journeyTotal: (journeyId: number) =>
    ["moments", "journey-totals", journeyId] as const,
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

export function useJourneyMomentsEarned(journeyId: number) {
  return useQuery({
    queryKey: momentsKeys.journeyTotal(journeyId),
    staleTime: 30_000,
    queryFn: () => strideApi.getJourneyMoments(journeyId),
  });
}
