export interface FrontendErrorEventResponse {
  db_id: number;
  created_at: string;
  id: string;
  timestamp: string;
  fingerprint: string;
  level: string;
  source: string;
  error_name: string | null;
  message: string;
  route: string | null;
  url: string | null;
  component: string | null;
  operation: string | null;
  stack: string | null;
  component_stack: string | null;
  cause: string | null;
  filename: string | null;
  error_lineno: number | null;
  error_colno: number | null;
  http_method: string | null;
  endpoint: string | null;
  status_code: number | null;
  app_version: string;
  user_agent: string;
  viewport_width: number;
  viewport_height: number;
  online_status: boolean;
  metadata: Record<string, unknown> | null;
}

export interface BackendLogEventResponse {
  db_id: number;
  timestamp: string;
  level: string;
  logger_name: string;
  source: string;
  fingerprint: string;
  request_id: string | null;
  method: string | null;
  path: string | null;
  route: string | null;
  status_code: number | null;
  operation: string | null;
  component: string | null;
  module: string;
  function: string;
  exception_type: string | null;
  message: string;
  traceback: string | null;
  application_version: string;
  environment: string;
  process_id: number;
  thread_id: number;
  python_version: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export type EventDaysFilter = "7d" | "30d" | "all";

export interface FrontendErrorFilters {
  source: string;
  level: string;
  days: EventDaysFilter;
}

export interface BackendLogFilters {
  level: string;
  days: EventDaysFilter;
}

export type ApiSchema = {
  $ref?: string;
  type?: string | string[];
  items?: ApiSchema;
  anyOf?: ApiSchema[];
  title?: string;
};

export type ApiContent = Record<string, { schema?: ApiSchema }>;

export type ApiOperation = {
  method: string;
  path: string;
  tags: string[];
  summary: string;
  description: string | null;
  operation_id: string | null;
  deprecated: boolean;
  documented: boolean;
  access: "developer" | "session" | "unspecified";
  parameters: {
    $ref?: string;
    name?: string;
    in?: string;
    required?: boolean;
    description?: string;
    schema?: ApiSchema;
  }[];
  request_body: {
    $ref?: string;
    required?: boolean;
    description?: string;
    content?: ApiContent;
  } | null;
  responses: Record<
    string,
    { $ref?: string; description?: string; content?: ApiContent }
  >;
};

export type ApiCatalog = {
  title: string;
  version: string;
  openapi_version: string;
  operations: ApiOperation[];
};

export type DatabaseTable = {
  name: string;
  kind: string;
  column_count: number;
  without_rowid: boolean;
  strict: boolean;
};

export type DatabaseForeignKey = {
  id: number;
  source_table: string;
  target_table: string;
  columns: { source_column: string; target_column: string | null }[];
  on_update: string;
  on_delete: string;
};

export type DatabaseCatalog = {
  tables: DatabaseTable[];
  foreign_keys: DatabaseForeignKey[];
  key_columns: Record<
    string,
    Pick<DatabaseColumn, "name" | "declared_type" | "primary_key_position">[]
  >;
};

export type DatabaseColumn = {
  name: string;
  declared_type: string;
  not_null: boolean;
  primary_key_position: number;
  default_sql: string | null;
  visibility: number;
  protected: boolean;
};

export type DatabaseCell = {
  kind: "null" | "integer" | "real" | "text" | "blob" | "protected";
  value: string | null;
};

export type DatabaseRecordPage = {
  table: DatabaseTable;
  columns: DatabaseColumn[];
  indexes: {
    name: string;
    unique: boolean;
    partial: boolean;
    origin: string;
    columns: (string | null)[];
  }[];
  rows: DatabaseCell[][];
  total: number;
  offset: number;
  limit: number;
};
