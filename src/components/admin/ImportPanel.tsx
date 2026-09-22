import React, { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import {
  FIELDS,
  downloadTemplate,
  guessHeaderRow,
  headersOf,
  readWorkbook,
  rowsOf,
  runMappedImport,
  suggestMapping,
  type ImportKind,
  type SheetData,
} from "@/lib/import-runner";
import { backfillCampus, clearSpecCache, populateCellLabels, relinkRooms } from "@/lib/auto-geocode";
import { ChevronDown, ChevronRight, Download, RefreshCw } from "lucide-react";

interface Campus {
  id: string;
  name: string;
}
interface Job {
  id: string;
  kind: string;
  status: string;
  filename?: string;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  errorCount: number;
  createdAt: string;
  errors?: { row: number; message: string }[] | null;
}

const KINDS: { id: ImportKind; label: string; blurb: string }[] = [
  { id: "BUILDINGS", label: "Buildings", blurb: "One row per building, with its coordinate." },
  {
    id: "ROOMS",
    label: "Offices & rooms",
    blurb: "One row per office. Buildings are created or matched by their ID.",
  },
  { id: "FEATURES", label: "Features", blurb: "Street lights, poles, roads, footpaths, polygons." },
  { id: "GRIDS", label: "Grid cells", blurb: "Only needed to override auto-generated cells." },
];

export default function ImportPanel({ campusId: fixedCampus }: { campusId?: string } = {}) {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [campusId, setCampusId] = useState(fixedCampus ?? "");
  const [kind, setKind] = useState<ImportKind>("BUILDINGS");
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [sheetName, setSheetName] = useState("");
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const reload = () =>
    api<Job[]>("/imports")
      .then(setJobs)
      .catch(() => setJobs([]));

  useEffect(() => {
    if (!fixedCampus)
      api<Campus[]>("/campus")
        .then((c) => {
          setCampuses(c);
          if (c[0]) setCampusId((v) => v || c[0].id);
        })
        .catch(() => {});
    reload();
  }, [fixedCampus]);

  useEffect(() => {
    if (fixedCampus) setCampusId(fixedCampus);
  }, [fixedCampus]);

  const sheet = useMemo(() => sheets.find((s) => s.name === sheetName), [sheets, sheetName]);
  const headers = useMemo(() => (sheet ? headersOf(sheet.matrix, headerRow) : []), [sheet, headerRow]);
  const preview = useMemo(
    () => (sheet ? rowsOf(sheet.matrix, headerRow).slice(0, 5) : []),
    [sheet, headerRow],
  );
  const rowCount = useMemo(() => (sheet ? rowsOf(sheet.matrix, headerRow).length : 0), [sheet, headerRow]);

  async function onFile(f: File | null) {
    setFile(f);
    setErr(null);
    setNote(null);
    if (!f) {
      setSheets([]);
      return;
    }
    const s = await readWorkbook(f);
    setSheets(s);
    const first = s[0];
    setSheetName(first?.name ?? "");
    const hr = first ? guessHeaderRow(first.matrix) : 0;
    setHeaderRow(hr);
    setMapping(first ? suggestMapping(kind, headersOf(first.matrix, hr)) : {});
  }

  // Re-suggest whenever the target type, sheet or header row changes.
  useEffect(() => {
    if (headers.length) setMapping(suggestMapping(kind, headers));
  }, [kind, sheetName, headerRow]); // eslint-disable-line react-hooks/exhaustive-deps

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !campusId) {
      setErr("Choose a campus and a file");
      return;
    }
    // A buildings sheet may only carry IDs and coordinates — the ID becomes the name.
    const satisfied = (key: string) =>
      Boolean(mapping[key]) || (kind === "BUILDINGS" && key === "name" && Boolean(mapping["code"]));
    const missing = FIELDS[kind].filter((f) => f.required && !satisfied(f.key)).map((f) => f.label);
    if (missing.length) {
      setErr(`Map a column for: ${missing.join(", ")}`);
      return;
    }
    setBusy(true);
    setErr(null);
    setNote(null);
    try {
      const me = await api<{ orgId: string | null }>("/auth/me");
      if (!me.orgId) throw new Error("No workspace selected");
      const res = await runMappedImport({
        kind,
        orgId: me.orgId,
        campusId,
        file,
        sheetName,
        headerRow,
        mapping,
      });
      // Every upload refreshes the grid so cells and their names stay in sync.
      clearSpecCache(campusId);
      const linked = await relinkRooms(campusId);
      await backfillCampus(campusId);
      const labelled = await populateCellLabels(campusId);
      setNote(
        `${res.created} added, ${res.updated} updated, ${res.errors.length} skipped · ${linked} office(s) placed · ${labelled} grid cell(s) named`,
      );
      await reload();
    } catch (e) {
      setErr((e as Error).message);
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

  const statusClass = (s: string) =>
    s === "COMPLETED"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : s === "FAILED"
        ? "bg-destructive/15 text-destructive"
        : s === "RUNNING"
          ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
          : "bg-muted text-muted-foreground";

  return (
    <section className="space-y-5">
      <form onSubmit={upload} className="space-y-4 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          {!fixedCampus && (
            <label className="flex flex-col text-sm">
              <span className="mb-1 text-muted-foreground">Campus / region</span>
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
          )}
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">What is in this file?</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as ImportKind)}
              className="rounded-md border border-border bg-background px-2 py-1.5"
            >
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">File (.xlsx)</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <button
            type="button"
            onClick={() => downloadTemplate(kind)}
            className="text-sm text-primary underline"
          >
            Download template
          </button>
        </div>
        <p className="text-xs text-muted-foreground">{KINDS.find((k) => k.id === kind)?.blurb}</p>

        {sheets.length > 0 && (
          <div className="space-y-3 rounded-md border border-border bg-background p-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col text-sm">
                <span className="mb-1 text-muted-foreground">Sheet</span>
                <select
                  value={sheetName}
                  onChange={(e) => {
                    setSheetName(e.target.value);
                    const s = sheets.find((x) => x.name === e.target.value);
                    setHeaderRow(s ? guessHeaderRow(s.matrix) : 0);
                  }}
                  className="rounded-md border border-border bg-background px-2 py-1.5"
                >
                  {sheets.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col text-sm">
                <span className="mb-1 text-muted-foreground">Column titles are on row</span>
                <input
                  type="number"
                  min={1}
                  value={headerRow + 1}
                  onChange={(e) => setHeaderRow(Math.max(0, Number(e.target.value) - 1))}
                  className="w-24 rounded-md border border-border bg-background px-2 py-1.5"
                />
              </label>
              <span className="pb-2 text-xs text-muted-foreground">{rowCount} data row(s)</span>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                Match the columns
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {FIELDS[kind].map((f) => (
                  <label key={f.key} className="flex flex-col text-xs">
                    <span className="mb-1 text-muted-foreground">
                      {f.label}
                      {f.required && <span className="text-destructive"> *</span>}
                    </span>
                    <select
                      value={mapping[f.key] ?? ""}
                      onChange={(e) =>
                        setMapping((m) => ({ ...m, [f.key]: e.target.value || undefined! }))
                      }
                      className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                    >
                      <option value="">— not in this file —</option>
                      {headers.filter(Boolean).map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                    {f.hint && <span className="mt-0.5 text-[11px] text-muted-foreground">{f.hint}</span>}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Survey coordinates in metres (eastings / northings) are converted automatically, and
                every record is placed in its grid cell.
              </p>
            </div>

            {preview.length > 0 && (
              <div className="overflow-x-auto rounded border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted text-muted-foreground">
                    <tr>
                      {headers.filter(Boolean).map((h) => (
                        <th key={h} className="whitespace-nowrap px-2 py-1 text-left">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((r, i) => (
                      <tr key={i} className="border-t border-border">
                        {headers.filter(Boolean).map((h) => (
                          <td key={h} className="max-w-[180px] truncate px-2 py-1">
                            {String(r[h] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            disabled={busy || !file}
            className="rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {busy ? "Importing…" : "Import"}
          </button>
          {note && <span className="text-sm text-emerald-600 dark:text-emerald-400">{note}</span>}
          {err && <span className="text-sm text-destructive">{err}</span>}
        </div>
      </form>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Recent uploads</h3>
        <button onClick={reload} className="rounded p-1 text-muted-foreground hover:bg-muted">
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-2 py-2" />
              <th className="px-3 py-2 text-left">When</th>
              <th className="px-3 py-2 text-left">Type</th>
              <th className="px-3 py-2 text-left">File</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="px-3 py-2 text-right">Rows</th>
              <th className="px-3 py-2 text-right">Added</th>
              <th className="px-3 py-2 text-right">Updated</th>
              <th className="px-3 py-2 text-right">Skipped</th>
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
                        type="button"
                        onClick={() => setOpenId(open ? null : j.id)}
                        disabled={!hasErrors}
                        className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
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
                  {open && hasErrors && (
                    <tr className="border-t border-border bg-muted/40">
                      <td colSpan={9} className="px-4 py-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold text-muted-foreground">
                            Rows that were skipped
                          </span>
                          <button
                            type="button"
                            onClick={() => downloadErrorsCsv(j)}
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            <Download className="h-3 w-3" /> Download list
                          </button>
                        </div>
                        <ul className="max-h-48 space-y-1 overflow-auto text-xs">
                          {(j.errors ?? []).map((e, i) => (
                            <li key={i}>
                              <span className="font-mono text-muted-foreground">row {e.row}</span> —{" "}
                              {e.message}
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {jobs.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-sm text-muted-foreground">
                  No uploads yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
