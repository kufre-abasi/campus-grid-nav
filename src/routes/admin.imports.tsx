import { createFileRoute } from "@tanstack/react-router";
import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { downloadTemplate, runImport } from "@/lib/import-runner";
import { ChevronDown, ChevronRight, Download, RefreshCw, Upload } from "lucide-react";

export const Route = createFileRoute("/admin/imports")({ component: Imports });

type Kind = "GRIDS" | "BUILDINGS" | "FEATURES";
interface Campus {
  id: string;
  name: string;
}
interface Job {
  id: string;
  kind: Kind;
  status: string;
  filename?: string;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  errorCount: number;
  createdAt: string;
  errors?: { row: number; message: string }[] | null;
}

function Imports() {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [kind, setKind] = useState<Kind>("GRIDS");
  const [campusId, setCampusId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const reload = () =>
    api<Job[]>("/imports")
      .then(setJobs)
      .catch(() => setJobs([]));

  useEffect(() => {
    api<Campus[]>("/campus")
      .then((c) => {
        setCampuses(c);
        if (c[0]) setCampusId(c[0].id);
      })
      .catch(() => {});
    reload();
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const running = jobs.some((j) => j.status === "RUNNING" || j.status === "QUEUED");
    if (!running) return;
    const id = setInterval(reload, 3000);
    return () => clearInterval(id);
  }, [jobs, autoRefresh]);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !campusId) {
      setErr("Pick a file and campus");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const me = await api<{ orgId: string | null }>("/auth/me");
      if (!me.orgId) throw new Error("No workspace selected");
      await runImport({ kind, orgId: me.orgId, campusId, file });
      await reload();
      setFile(null);
      (document.getElementById("import-file") as HTMLInputElement | null)?.form?.reset();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function downloadErrorsCsv(job: Job) {
    const rows = job.errors ?? [];
    const csv = [["row", "message"], ...rows.map((r) => [r.row, r.message])]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `import-${job.id}-errors.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  function retry(job: Job) {
    // Recovery flow: pre-select the same kind + campus and jump the user to
    // the upload form so they can re-submit a corrected file.
    setKind(job.kind);
    if ((job as any).campusId) setCampusId((job as any).campusId);
    document.getElementById("import-file")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const statusClass = (s: string) =>
    s === "COMPLETED"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : s === "FAILED"
        ? "bg-destructive/15 text-destructive"
        : s === "RUNNING"
          ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
          : "bg-muted text-muted-foreground";

  return (
    <section className="space-y-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Bulk import</h2>
          <p className="text-sm text-muted-foreground">
            Upload an Excel (.xlsx) file. The system parses, validates and applies rows
            individually.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)}
          />{" "}
          Auto-refresh
          <button onClick={reload} className="ml-1 rounded p-1 hover:bg-muted">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </label>
      </div>

      <form onSubmit={upload} className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">Kind</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as Kind)}
              className="rounded-md border border-border bg-background px-2 py-1.5"
            >
              <option value="GRIDS">Grids</option>
              <option value="BUILDINGS">Buildings</option>
              <option value="FEATURES">Features (WKT)</option>
            </select>
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">Campus</span>
            <select
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              className="rounded-md border border-border bg-background px-2 py-1.5"
            >
              {campuses.length === 0 && <option value="">No campuses</option>}
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">File</span>
            <input
              id="import-file"
              type="file"
              accept=".xlsx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <button
            disabled={busy}
            className="rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {busy ? "Uploading…" : "Upload"}
          </button>
          <button
            type="button"
            onClick={() => downloadTemplate(kind)}
            className="text-sm text-primary underline"
          >
            Download template
          </button>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
      </form>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2" />
              <th className="px-3 py-2 text-left">When</th>
              <th className="px-3 py-2 text-left">Kind</th>
              <th className="px-3 py-2 text-left">File</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="px-3 py-2 text-right">Rows</th>
              <th className="px-3 py-2 text-right">Created</th>
              <th className="px-3 py-2 text-right">Updated</th>
              <th className="px-3 py-2 text-right">Errors</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => {
              const open = openId === j.id;
              const hasErrors = (j.errors?.length ?? 0) > 0;
              return (
                <React.Fragment key={j.id}>
                  <tr className="border-t border-border">
                    <td className="px-2 py-2">
                      <button
                        onClick={() => setOpenId(open ? null : j.id)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted"
                        disabled={!hasErrors && j.status !== "FAILED"}
                      >
                        {open ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-2">{new Date(j.createdAt).toLocaleString()}</td>
                    <td className="px-3 py-2">{j.kind}</td>
                    <td className="px-3 py-2">{j.filename ?? "—"}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClass(j.status)}`}
                      >
                        {j.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{j.totalRows}</td>
                    <td className="px-3 py-2 text-right text-emerald-600 dark:text-emerald-400">
                      {j.createdCount}
                    </td>
                    <td className="px-3 py-2 text-right text-blue-600 dark:text-blue-400">
                      {j.updatedCount}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${j.errorCount > 0 ? "text-destructive" : ""}`}
                    >
                      {j.errorCount}
                    </td>
                  </tr>
                  {open && (
                    <tr className="border-t border-border bg-muted/40">
                      <td colSpan={9} className="px-4 py-3">
                        {hasErrors ? (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="text-xs font-semibold text-muted-foreground">
                                Error rows
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => downloadErrorsCsv(j)}
                                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs hover:bg-muted"
                                >
                                  <Download className="h-3 w-3" /> Errors CSV
                                </button>
                                <button
                                  onClick={() => retry(j)}
                                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs text-primary hover:bg-primary/20"
                                >
                                  <Upload className="h-3 w-3" /> Retry with fixed file
                                </button>
                              </div>
                            </div>
                            <div className="max-h-56 overflow-auto rounded border border-border bg-background">
                              <table className="w-full text-xs">
                                <thead className="text-muted-foreground">
                                  <tr>
                                    <th className="px-2 py-1 text-left">Row</th>
                                    <th className="px-2 py-1 text-left">Message</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {j.errors!.map((e, i) => (
                                    <tr key={i} className="border-t border-border">
                                      <td className="px-2 py-1 font-mono">{e.row}</td>
                                      <td className="px-2 py-1 text-destructive">{e.message}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            No detailed errors reported for this job.
                          </p>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {jobs.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">
                  No imports yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
