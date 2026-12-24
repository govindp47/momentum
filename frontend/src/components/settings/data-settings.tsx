import { Download, FileArchive, FileJson, LoaderCircle } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useExportCsv, useExportJson } from "@/hooks/queries/use-stride";

const formats = [
  {
    format: "json",
    title: "Journey data",
    description: "Journeys, milestones, achievements, and progress events.",
    label: "Download JSON",
    icon: FileJson,
  },
  {
    format: "csv",
    title: "Progress history",
    description: "A ZIP archive with one CSV per journey.",
    label: "Download CSV ZIP",
    icon: FileArchive,
  },
] as const;

type Format = (typeof formats)[number]["format"];

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function DataSettings() {
  const json = useExportJson();
  const csv = useExportCsv();
  const [pending, setPending] = useState<Format | null>(null);
  const [notice, setNotice] = useState<"ready" | "error" | null>(null);

  async function download(format: Format) {
    if (pending) return;
    setPending(format);
    setNotice(null);
    try {
      if (format === "json") {
        const { data } = await json.refetch({ throwOnError: true });
        if (!data?.content) throw new Error("Missing journey export");
        saveFile(
          new Blob([data.content], { type: "application/json" }),
          "stride-export.json",
        );
      } else {
        const { data } = await csv.refetch({ throwOnError: true });
        if (!data?.size) throw new Error("Missing progress export");
        saveFile(data, "stride-export.zip");
      }
      setNotice("ready");
    } catch {
      setNotice("error");
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      {formats.map(({ format, title, description, label, icon: Icon }) => (
        <div className="settings-block settings-row" key={format}>
          <div className="flex min-w-0 items-start gap-3">
            <Icon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-(--settings-accent)"
            />
            <div>
              <h3 className="text-sm font-semibold">{title}</h3>
              <p className="settings-copy">{description}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            className="settings-outline"
            disabled={pending !== null}
            onClick={() => void download(format)}
          >
            {pending === format ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <Download aria-hidden="true" />
            )}
            {pending === format ? "Preparing…" : label}
          </Button>
        </div>
      ))}
      {notice && (
        <p
          className={`px-4 pb-4 text-xs sm:px-5 ${notice === "error" ? "text-destructive" : "text-(--settings-accent)"}`}
          role={notice === "error" ? "alert" : "status"}
        >
          {notice === "error"
            ? "The export couldn’t download. Please try again."
            : "Download started."}
        </p>
      )}
    </>
  );
}
