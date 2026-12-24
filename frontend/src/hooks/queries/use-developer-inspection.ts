import { useQuery } from "@tanstack/react-query";

import { developerApi } from "@/api/developer";

const keys = {
  apis: ["developer-inspection", "apis"] as const,
  database: ["developer-inspection", "database"] as const,
  records: (table: string, offset: number, limit: number) =>
    ["developer-inspection", "records", table, offset, limit] as const,
};

const inspectionQueryOptions = {
  gcTime: 0,
  retry: false,
  refetchInterval: 15_000,
};

export function useApiCatalog() {
  return useQuery({
    ...inspectionQueryOptions,
    queryKey: keys.apis,
    queryFn: developerApi.getApiCatalog,
  });
}

export function useDatabaseCatalog() {
  return useQuery({
    ...inspectionQueryOptions,
    queryKey: keys.database,
    queryFn: developerApi.getDatabaseCatalog,
  });
}

export function useDatabaseRecords(
  table: string,
  offset: number,
  limit: number,
) {
  return useQuery({
    ...inspectionQueryOptions,
    queryKey: keys.records(table, offset, limit),
    queryFn: () => developerApi.getRecords(table, offset, limit),
    enabled: table !== "",
  });
}
