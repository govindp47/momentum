import { ArrowDownToLine, ArrowUpFromLine, ShieldCheck } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ApiContent, ApiOperation, ApiSchema } from "@/types/developer";

import { inspectionAccent } from "./inspection-ui";
import { methodTheme } from "./route-method-theme";

const accessLabels = {
  developer: "Developer mode",
  session: "Owner session",
  unspecified: "No owner gate detected",
};

export function MethodLabel({ method }: { method: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold",
        methodTheme[method]?.label ??
          "border-border bg-muted text-muted-foreground",
      )}
    >
      {method}
    </span>
  );
}

export function RoutePath({ path }: { path: string }) {
  return (
    <code className="font-mono wrap-anywhere">
      {path.split(/(\{[^}]+\})/).map((segment, index) => (
        <span
          key={index}
          className={segment.startsWith("{") ? inspectionAccent : undefined}
        >
          {segment}
        </span>
      ))}
    </code>
  );
}

function schemaLabel(schema?: ApiSchema): string {
  if (schema?.$ref) return schema.$ref.split("/").at(-1) ?? schema.$ref;
  if (schema?.anyOf) return schema.anyOf.map(schemaLabel).join(" | ");
  if (schema?.items) return `${schemaLabel(schema.items)}[]`;
  if (Array.isArray(schema?.type)) return schema.type.join(" | ");
  return schema?.type ?? schema?.title ?? "Schema";
}

function PayloadTypes({ content }: { content: ApiContent | undefined }) {
  return Object.entries(content ?? {}).map(([format, payload]) => (
    <div
      key={format}
      className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs"
    >
      {payload.schema && (
        <code className="font-mono text-[11px] font-medium wrap-anywhere">
          {schemaLabel(payload.schema)}
        </code>
      )}
      <span className="text-[11px] wrap-anywhere text-muted-foreground">
        {format}
      </span>
    </div>
  ));
}

function statusTone(code: string) {
  if (code.startsWith("2"))
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (code.startsWith("4"))
    return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  if (code.startsWith("5"))
    return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  return "border-border bg-muted text-muted-foreground";
}

export function OperationBrief({ operation }: { operation: ApiOperation }) {
  const {
    method,
    path,
    summary,
    description,
    parameters,
    responses,
    request_body,
  } = operation;
  const outcomes = Object.entries(responses);
  const success = outcomes.find(([status]) => status.startsWith("2"))?.[0];
  const inputCount = parameters.length + (request_body ? 1 : 0);

  return (
    <article
      aria-label="Operation details"
      className="min-w-0 overflow-hidden rounded-3xl border border-teal-500/25 bg-card/95 shadow-sm"
    >
      <div className="relative isolate space-y-3 border-b border-teal-500/20 p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[repeating-linear-gradient(135deg,transparent_0,transparent_13px,var(--color-teal-500)_14px,transparent_15px)] opacity-10 mask-[linear-gradient(245deg,black,transparent_54%)]"
        />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <MethodLabel method={method} />
          {operation.tags.map((tag) => (
            <span
              key={tag}
              className="text-xs font-medium text-muted-foreground"
            >
              {tag}
            </span>
          ))}
          {operation.deprecated && (
            <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
              Deprecated
            </span>
          )}
        </div>
        <h3 className="text-lg leading-tight font-bold tracking-tight wrap-anywhere sm:text-xl">
          {summary}
        </h3>
        <div className="rounded-xl border border-border/70 bg-background/70 px-2.5 py-2 text-xs leading-relaxed">
          <RoutePath path={path} />
        </div>
        {description && description !== summary && (
          <p className="text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
            {description}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck
              aria-hidden="true"
              className={cn("size-3.5", inspectionAccent)}
            />
            {accessLabels[operation.access]}
          </span>
          {success && (
            <span className="inline-flex items-center gap-1.5">
              <code
                className={cn(
                  "rounded border px-1 py-0.5 font-mono text-[10px] font-bold",
                  statusTone(success),
                )}
              >
                {success}
              </code>
              Success
            </span>
          )}
        </div>
      </div>

      {!operation.documented ? (
        <p className="p-4 text-sm text-muted-foreground">
          This route is registered without an OpenAPI contract.
        </p>
      ) : (
        <div className="p-4 sm:p-5">
          <ol className="relative space-y-4 before:absolute before:inset-y-3 before:left-3.5 before:border-l before:border-teal-500/25">
            <li className="relative grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-2.5">
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-xl border border-teal-500/30 bg-card",
                  inspectionAccent,
                )}
              >
                <ArrowDownToLine aria-hidden="true" className="size-3.5" />
              </span>
              <section className="min-w-0 space-y-2">
                <h4 className="flex min-h-7 flex-wrap items-center gap-2 text-sm font-semibold">
                  Request
                  {inputCount > 0 && (
                    <span className="text-xs font-normal text-muted-foreground">
                      {inputCount} {inputCount === 1 ? "input" : "inputs"}
                    </span>
                  )}
                </h4>
                {inputCount === 0 && (
                  <p className="text-xs text-muted-foreground">
                    No inputs documented.
                  </p>
                )}
                {parameters.length > 0 && (
                  <dl className="divide-y divide-border/60 rounded-xl border border-border/65 bg-background/45 px-2.5">
                    {parameters.map((input) => (
                      <div
                        key={input.$ref ?? `${input.in}:${input.name}`}
                        className="space-y-1 py-2 text-xs"
                      >
                        <dt className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <code className="font-mono font-semibold wrap-anywhere">
                            {input.name ?? input.$ref}
                          </code>
                          <span
                            className={cn(
                              "text-[10px] font-medium",
                              input.required
                                ? inspectionAccent
                                : "text-muted-foreground",
                            )}
                          >
                            {input.required ? "Required" : "Optional"}
                          </span>
                        </dt>
                        <dd className="wrap-anywhere text-muted-foreground">
                          {[input.in, input.schema && schemaLabel(input.schema)]
                            .filter(Boolean)
                            .join(" · ")}
                          {input.description && (
                            <p className="mt-0.5 leading-relaxed">
                              {input.description}
                            </p>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {request_body && (
                  <div className="space-y-1 rounded-xl border border-border/65 bg-background/45 p-2.5">
                    <p className="text-xs font-semibold">
                      Request body
                      <span className="ml-2 text-[10px] font-normal text-muted-foreground">
                        {request_body.required ? "Required" : "Optional"}
                      </span>
                    </p>
                    {request_body.description && (
                      <p className="text-xs text-muted-foreground">
                        {request_body.description}
                      </p>
                    )}
                    {request_body.$ref && (
                      <code className="text-xs wrap-anywhere">
                        {request_body.$ref}
                      </code>
                    )}
                    <PayloadTypes content={request_body.content} />
                  </div>
                )}
              </section>
            </li>
            <li className="relative grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-2.5">
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-xl border border-teal-500/30 bg-card",
                  inspectionAccent,
                )}
              >
                <ArrowUpFromLine aria-hidden="true" className="size-3.5" />
              </span>
              <section className="min-w-0 space-y-2">
                <h4 className="flex min-h-7 items-center text-sm font-semibold">
                  Responses
                </h4>
                {outcomes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No responses documented.
                  </p>
                ) : (
                  <dl className="divide-y divide-border/60 rounded-xl border border-border/65 bg-background/45 px-2.5">
                    {outcomes.map(([status, response]) => (
                      <div key={status} className="flex items-start gap-2 py-2">
                        <dt
                          className={cn(
                            "rounded border px-1 py-0.5 font-mono text-[10px] font-bold",
                            statusTone(status),
                          )}
                        >
                          {status}
                        </dt>
                        <dd className="min-w-0 space-y-1 text-xs wrap-anywhere">
                          <p>{response.description ?? response.$ref}</p>
                          <PayloadTypes content={response.content} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            </li>
          </ol>
          {operation.operation_id && (
            <p className="mt-4 flex flex-wrap items-baseline gap-2 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
              Operation ID{" "}
              <code className="font-mono wrap-anywhere">
                {operation.operation_id}
              </code>
            </p>
          )}
        </div>
      )}
    </article>
  );
}
