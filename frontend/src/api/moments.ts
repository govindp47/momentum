import { apiClient } from "@/api/client";
import type {
  MomentBalanceResponse,
  MomentHistoryResponse,
} from "@/types/moments";

const BASE = "/v1/moments";

export const momentsApi = {
  getBalance(): Promise<MomentBalanceResponse> {
    return apiClient.get<MomentBalanceResponse>(`${BASE}/balance`);
  },

  getHistory(
    limit: number,
    beforeId: number | null,
  ): Promise<MomentHistoryResponse> {
    const query = new URLSearchParams({ limit: String(limit) });
    if (beforeId !== null) query.set("before_id", String(beforeId));
    return apiClient.get<MomentHistoryResponse>(`${BASE}/history?${query}`);
  },
};
