import { apiClient } from "@/api/client";
import type {
  ApiCatalog,
  DatabaseCatalog,
  DatabaseRecordPage,
} from "@/types/developer";

export const developerApi = {
  getApiCatalog: () => apiClient.get<ApiCatalog>("/v1/developer/apis"),
  getDatabaseCatalog: () =>
    apiClient.get<DatabaseCatalog>("/v1/developer/database"),
  getRecords(table: string, offset: number, limit: number) {
    const params = new URLSearchParams({
      table,
      offset: String(offset),
      limit: String(limit),
    });
    return apiClient.get<DatabaseRecordPage>(
      `/v1/developer/database/records?${params}`,
    );
  },
};
