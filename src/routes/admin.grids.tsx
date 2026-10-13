import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { backfillCampus, populateCellLabels } from "@/lib/auto-geocode";
import { rowLabel, downloadText, buildGridCells, deriveAreaCode } from "@/lib/grid-builder";
import { supabase } from "@/integrations/supabase/client";
import * as XLSX from "xlsx";

export const Route = createFileRoute("/admin/grids")({ staticData: { sitemap: false }, component: GridsPage });

interface Grid {
  id: string;
  campusId: string;
  geocode: string;
  row: number;
  col: number;
  centerLat: number;
  centerLng: number;
  label?: string | null;
  notes?: string | null;
  version: number;
  updatedAt: string;
}
interface AuditRow {
  id: string;
  action: string;
  ts: string;
  diff?: any;
  actor?: any;
}

interface Occupant {
  geocode?: string | null;
  name: string;
  category?: string | null;
  code?: string | null;
  floor?: string | null;
  faculty?: string | null;
  department?: string | null;
  lat?: number | null;
  lng?: number | null;
}

/**
 * Cells are deterministic from the campus spec, so the full list is built in
 * the browser. Only cells that carry edits (label, notes, version > 1) are read
 * from the database and merged in — one small query instead of 350+ pages.
 */
async function loadCells(campusId: string): Promise<Grid[]> {
  const { data: c, error } = await supabase
    .from("campuses")
    .select('name, code, "centerLat", "centerLng", "gridRows", "gridCols", "gridSizeM", "updatedAt"')
    .eq("id", campusId)
    .single();
  if (error || !c) throw new Error(error?.message ?? "Campus not found");
  const edited = new Map<string, Grid>();
  for (let from = 0; ; from += 1000) {
    const { data, error: e2 } = await supabase
      .from("grids")
      .select("*")
      .eq("campusId", campusId)
      .or("label.not.is.null,notes.not.is.null,version.gt.1")
      .range(from, from + 999);
    if (e2) throw new Error(e2.message);
    for (const g of (data ?? []) as Grid[]) edited.set(g.geocode, g);
    if (!data || data.length < 1000) break;
  }
  return buildGridCells({
    centerLat: c.centerLat,
    centerLng: c.centerLng,
    rows: c.gridRows,
    cols: c.gridCols,
    sizeM: c.gridSizeM,
    code: c.code || deriveAreaCode(c.name),
  }).map(
    (cell) =>
      edited.get(cell.geocode) ?? {
        id: "",
        campusId,
        geocode: cell.geocode,
        row: cell.row,
        col: cell.col,
        centerLat: cell.centerLat,
        centerLng: cell.centerLng,
        label: null,
        notes: null,
        version: 1,
        updatedAt: c.updatedAt,
      },
  );
}

/** Database id of a cell that was built locally (looked up by its code). */
async function cellId(g: Grid) {
  if (g.id) return g.id;
  const { data } = await supabase
    .from("grids")
    .select("id")
    .eq("campusId", g.campusId)
    .eq("geocode", g.geocode)
    .maybeSingle();
  if (!data) throw new Error(`Cell ${g.geocode} is not saved yet`);
  return data.id;
}

function GridsPage() {
  const [campuses, setCampuses] = useState<{ id: string; name: string }[]>([]);
  const [campusId, setCampusId] = useState("");
  const [grids, setGrids] = useState<Grid[]>([]);
  const [buildings, setBuildings] = useState<Occupant[]>([]);
  const [rooms, setRooms] = useState<Occupant[]>([]);
  const [features, setFeatures] = useState<Occupant[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<Grid | null>(null);
  const [selected, setSelected] = useState<Grid | null>(null);
  const [loading, setLoading] = useState(false);
  const [onlyFilled, setOnlyFilled] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const PAGE = 200;
  const [history, setHistory] = useState<AuditRow[] | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);

  useEffect(() => {
    api<{ id: string; name: string }[]>("/campus")
      .then((c) => {
        setCampuses(c);
        if (c[0]) setCampusId((v) => v || c[0].id);
      })
      .catch((e) => setErr((e as Error).message));
  }, []);

  const load = () => {
    if (!campusId) return;
    const cid = encodeURIComponent(campusId);
    setLoading(true);
    Promise.all([
      loadCells(campusId),
      api<Occupant[]>(`/buildings?campusId=${cid}`),
      api<Occupant[]>(`/rooms?campusId=${cid}`),
      api<Occupant[]>(`/features?campusId=${cid}`),
    ])
      .then(([g, b, r, f]) => {
        setGrids(g);
        setBuildings(b);
        setRooms(r);
        setFeatures(f);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, [campusId]);

  /** How many buildings / offices / features sit in each cell. */
  const counts = useMemo(() => {
    const m = new Map<string, { b: number; r: number; f: number }>();
    const bump = (code: string | null | undefined, key: "b" | "r" | "f") => {
      if (!code) return;
      const c = m.get(code) ?? { b: 0, r: 0, f: 0 };
      c[key]++;
      m.set(code, c);
    };
    buildings.forEach((x) => bump(x.geocode, "b"));
    rooms.forEach((x) => bump(x.geocode, "r"));
    features.forEach((x) => bump(x.geocode, "f"));
    return m;
  }, [buildings, rooms, features]);

  /** Table rows: filtered and paged so 100k+ cells never hit the page at once. */
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grids.filter(
      (g) =>
        (!onlyFilled || counts.has(g.geocode) || g.label || g.notes) &&
        (!q || g.geocode.toLowerCase().includes(q) || (g.label ?? "").toLowerCase().includes(q)),
    );
  }, [grids, counts, onlyFilled, search]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE));
  const pageRows = visible.slice(page * PAGE, page * PAGE + PAGE);
  useEffect(() => setPage(0), [campusId, onlyFilled, search]);

  async function refreshCells() {
    if (!campusId) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await backfillCampus(campusId);
      const labelled = await populateCellLabels(campusId);
      setNote(
        `${res.assigned} record(s) placed, ${res.cellsCreated} cell(s) created, ${labelled} named`,
      );
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** One export record per grid cell, with everything that sits inside it. */
  function buildExport() {
    // Group once so each cell lookup is O(1) even on 100k+ cell grids.
    const group = (list: Occupant[]) => {
      const m = new Map<string, Occupant[]>();
      for (const x of list) if (x.geocode) (m.get(x.geocode) ?? m.set(x.geocode, []).get(x.geocode)!).push(x);
      return m;
    };
    const gb = group(buildings), gr = group(rooms), gf = group(features);
    const none: Occupant[] = [];
    const by = (list: Occupant[], code: string) =>
      (list === buildings ? gb : list === rooms ? gr : gf).get(code) ?? none;
    const campusName = campuses.find((c) => c.id === campusId)?.name ?? "campus";
    return {
      campusName,
      records: grids
        .slice()
        .sort((a, b) => a.row - b.row || a.col - b.col)
        .map((g) => ({
          geocode: g.geocode,
          row: rowLabel(g.row),
          column: g.col + 1,
          row_index: g.row,
          column_index: g.col,
          label: g.label ?? null,
          notes: g.notes ?? null,
          version: g.version,
          updated_at: g.updatedAt,
          center: { latitude: g.centerLat, longitude: g.centerLng },
          buildings: by(buildings, g.geocode).map((b) => ({
            name: b.name,
            code: b.code ?? null,
            category: b.category ?? null,
            faculty: b.faculty ?? null,
            latitude: b.lat ?? null,
            longitude: b.lng ?? null,
          })),
          offices: by(rooms, g.geocode).map((r) => ({
            name: r.name,
            code: r.code ?? null,
            floor: r.floor ?? null,
            category: r.category ?? null,
            faculty: r.faculty ?? null,
            department: r.department ?? null,
          })),
          features: by(features, g.geocode).map((f) => ({
            name: f.name,
            category: f.category ?? null,
          })),
          locations: [
            ...by(buildings, g.geocode).map((x) => x.name),
            ...by(rooms, g.geocode).map((x) => x.name),
            ...by(features, g.geocode).map((x) => x.name),
          ],
        })),
    };
  }

  function exportJson() {
    const { campusName, records } = buildExport();
    downloadText(
      `${campusName.replace(/\W+/g, "-").toLowerCase()}-grid.json`,
      JSON.stringify({ campus: campusName, cellCount: records.length, grid: records }),
      "application/json",
    );
  }

  function exportXlsx() {
    const { campusName, records } = buildExport();
    const cells = records.map((r) => ({
      geocode: r.geocode,
      row: r.row,
      column: r.column,
      center_latitude: r.center.latitude,
      center_longitude: r.center.longitude,
      label: r.label ?? "",
      notes: r.notes ?? "",
      buildings: r.buildings.map((b) => b.name).join("; "),
      offices: r.offices.map((o) => o.name).join("; "),
      features: r.features.map((f) => f.name).join("; "),
      version: r.version,
      updated_at: r.updated_at,
    }));
    const flat = (rowsOut: Record<string, unknown>[]) => rowsOut;
    const buildingRows = flat(
      records.flatMap((r) =>
        r.buildings.map((b) => ({ geocode: r.geocode, row: r.row, column: r.column, ...b })),
      ),
    );
    const officeRows = flat(
      records.flatMap((r) =>
        r.offices.map((o) => ({ geocode: r.geocode, row: r.row, column: r.column, ...o })),
      ),
    );
    const featureRows = flat(
      records.flatMap((r) =>
        r.features.map((f) => ({ geocode: r.geocode, row: r.row, column: r.column, ...f })),
      ),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cells), "Grid cells");
    if (buildingRows.length)
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(buildingRows), "Buildings");
    if (officeRows.length)
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(officeRows), "Offices");
    if (featureRows.length)
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(featureRows), "Features");
    XLSX.writeFile(wb, `${campusName.replace(/\W+/g, "-").toLowerCase()}-grid.xlsx`, { compression: true });
  }

  async function save() {
    if (!editing) return;
    await api(`/grids/${await cellId(editing)}`, {
      method: "PATCH",
      body: JSON.stringify({
        label: editing.label,
        notes: editing.notes,
        centerLat: editing.centerLat,
        centerLng: editing.centerLng,
      }),
    });
    setEditing(null);
    await load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this grid cell?")) return;
    await api(`/grids/${id}`, { method: "DELETE" });
    await load();
  }

  /** Everything that sits inside one cell, for the detail panel. */
  function cellContents(g: Grid) {
    const by = (list: Occupant[]) => list.filter((x) => x.geocode === g.geocode);
    return { buildings: by(buildings), offices: by(rooms), features: by(features) };
  }

  /** Download a single cell's record (same shape as the campus export). */
  function exportCell(g: Grid) {
    const c = cellContents(g);
    const record = {
      geocode: g.geocode,
      row: rowLabel(g.row),
      column: g.col + 1,
      row_index: g.row,
      column_index: g.col,
      label: g.label ?? null,
      notes: g.notes ?? null,
      version: g.version,
      updated_at: g.updatedAt,
      center: { latitude: g.centerLat, longitude: g.centerLng },
      buildings: c.buildings.map((b) => ({
        name: b.name,
        code: b.code ?? null,
        category: b.category ?? null,
        faculty: b.faculty ?? null,
        latitude: b.lat ?? null,
        longitude: b.lng ?? null,
      })),
      offices: c.offices.map((r) => ({
        name: r.name,
        code: r.code ?? null,
        floor: r.floor ?? null,
        category: r.category ?? null,
        faculty: r.faculty ?? null,
        department: r.department ?? null,
        latitude: r.lat ?? null,
        longitude: r.lng ?? null,
      })),
      features: c.features.map((f) => ({
        name: f.name,
        category: f.category ?? null,
        latitude: f.lat ?? null,
        longitude: f.lng ?? null,
      })),
    };
    downloadText(
      `${g.geocode}.json`,
      JSON.stringify({ campus: campuses.find((c) => c.id === campusId)?.name ?? "campus", cell: record }, null, 2),
      "application/json",
    );
  }

  async function openHistory(id: string) {
    setHistoryFor(id);
    const h = await api<AuditRow[]>(`/grids/${id}/history`);
    setHistory(h);
  }

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold">Grids</h2>
          <p className="text-sm text-muted-foreground">Edit cells and browse version history.</p>
        </div>
        <div className="flex items-end gap-3">
          <label className="text-sm">
            <span className="mr-2 text-muted-foreground">Campus</span>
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
          <button
            onClick={refreshCells}
            disabled={busy || !campusId}
            className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-60"
          >
            {busy ? "Working…" : "Refresh cells & names"}
          </button>
          <button
            onClick={exportJson}
            disabled={!grids.length || loading}
            className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-60"
          >
            Export JSON
          </button>
          <button
            onClick={exportXlsx}
            disabled={!grids.length || loading}
            className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-60"
          >
            Export Excel
          </button>
        </div>
      </div>
      {note && <p className="text-sm text-emerald-600 dark:text-emerald-400">{note}</p>}
      {err && <p className="text-sm text-destructive">{err}</p>}

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search code or name, e.g. UNIUYO-MC-KB267"
          className="w-72 rounded-md border border-border bg-background px-2 py-1.5"
        />
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={onlyFilled} onChange={(e) => setOnlyFilled(e.target.checked)} />
          Only cells with contents
        </label>
        <span className="text-muted-foreground">
          {loading
            ? "Loading cells…"
            : `${visible.length.toLocaleString()} of ${grids.length.toLocaleString()} cells`}
        </span>
        <span className="ml-auto inline-flex items-center gap-2">
          <button
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-md border border-border px-2 py-1 disabled:opacity-50"
          >
            Prev
          </button>
          Page {page + 1} / {pages}
          <button
            disabled={page >= pages - 1}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-border px-2 py-1 disabled:opacity-50"
          >
            Next
          </button>
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Geocode</th>
              <th className="px-3 py-2 text-right">Row/Col</th>
              <th className="px-3 py-2 text-right">Center</th>
              <th className="px-3 py-2 text-left">What's in it</th>
              <th className="px-3 py-2 text-right">Buildings</th>
              <th className="px-3 py-2 text-right">Offices</th>
              <th className="px-3 py-2 text-right">Features</th>
              <th className="px-3 py-2 text-right">v</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {pageRows.map((g) => (
              <tr
                key={g.geocode}
                onClick={() => setSelected(g)}
                className="cursor-pointer border-t border-border hover:bg-muted/50"
                title="Click for cell details"
              >
                <td className="px-3 py-2 font-mono">{g.geocode}</td>
                <td className="px-3 py-2 text-right">
                  {rowLabel(g.row)}/{String(g.col + 1).padStart(2, "0")}
                </td>
                <td className="px-3 py-2 text-right font-mono text-xs">
                  {g.centerLat.toFixed(5)}, {g.centerLng.toFixed(5)}
                </td>
                <td className="max-w-[260px] px-3 py-2">{g.label ?? "—"}</td>
                <td className="px-3 py-2 text-right">{counts.get(g.geocode)?.b ?? 0}</td>
                <td className="px-3 py-2 text-right">{counts.get(g.geocode)?.r ?? 0}</td>
                <td className="px-3 py-2 text-right">{counts.get(g.geocode)?.f ?? 0}</td>
                <td className="px-3 py-2 text-right">{g.version}</td>
                <td className="px-3 py-2 text-right space-x-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => setEditing(g)}
                    className="text-xs text-primary hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => cellId(g).then(openHistory).catch((e) => setErr(e.message))}
                    className="text-xs text-muted-foreground hover:underline"
                  >
                    History
                  </button>
                  <button
                    onClick={() => cellId(g).then(remove).catch((e) => setErr(e.message))}
                    className="text-xs text-destructive hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {pageRows.length === 0 && !loading && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">
                  {!campusId
                    ? "Choose a campus."
                    : grids.length
                      ? "No cells match. Untick \"Only cells with contents\" to see every cell."
                      : "No cells yet — upload data or refresh cells."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] overflow-auto rounded-2xl border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const c = cellContents(selected);
              const coord = (x: Occupant) =>
                x.lat != null && x.lng != null
                  ? `${x.lat.toFixed(6)}, ${x.lng.toFixed(6)}`
                  : "not mapped";
              const Section = ({
                title,
                items,
                render,
              }: {
                title: string;
                items: Occupant[];
                render: (x: Occupant) => string;
              }) => (
                <div>
                  <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {title} ({items.length})
                  </h4>
                  {items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None in this cell.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {items.map((x, i) => (
                        <li key={i} className="rounded-md border border-border/60 px-3 py-2 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{x.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {coord(x)}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">{render(x)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
              return (
                <>
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-mono text-lg font-semibold">{selected.geocode}</h3>
                      <p className="text-sm text-muted-foreground">
                        Row {rowLabel(selected.row)} · Column {selected.col + 1} · Centre{" "}
                        {selected.centerLat.toFixed(6)}, {selected.centerLng.toFixed(6)} · v
                        {selected.version}
                      </p>
                      {selected.label && <p className="mt-1 text-sm">{selected.label}</p>}
                      {selected.notes && (
                        <p className="text-xs text-muted-foreground">{selected.notes}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        onClick={() => exportCell(selected)}
                        className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted"
                      >
                        Export cell JSON
                      </button>
                      <button
                        onClick={() => setSelected(null)}
                        className="rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                        aria-label="Close"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <Section
                      title="Buildings"
                      items={c.buildings}
                      render={(b) =>
                        [b.code && `Code ${b.code}`, b.category, b.faculty]
                          .filter(Boolean)
                          .join(" · ") || "—"
                      }
                    />
                    <Section
                      title="Offices"
                      items={c.offices}
                      render={(r) =>
                        [
                          r.code && `Code ${r.code}`,
                          r.floor && `Floor ${r.floor}`,
                          r.department,
                          r.faculty,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"
                      }
                    />
                    <Section
                      title="Features"
                      items={c.features}
                      render={(f) => f.category ?? "—"}
                    />
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {editing && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold mb-4">Edit {editing.geocode}</h3>
            <div className="space-y-3 text-sm">
              <label className="block">
                <span className="text-muted-foreground">Label</span>
                <input
                  value={editing.label ?? ""}
                  onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                />
              </label>
              <label className="block">
                <span className="text-muted-foreground">Notes</span>
                <textarea
                  value={editing.notes ?? ""}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                  rows={3}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-muted-foreground">Lat</span>
                  <input
                    type="number"
                    step="0.00001"
                    value={editing.centerLat}
                    onChange={(e) =>
                      setEditing({ ...editing, centerLat: parseFloat(e.target.value) })
                    }
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-muted-foreground">Lng</span>
                  <input
                    type="number"
                    step="0.00001"
                    value={editing.centerLng}
                    onChange={(e) =>
                      setEditing({ ...editing, centerLng: parseFloat(e.target.value) })
                    }
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                  />
                </label>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setEditing(null)}
                className="text-sm px-3 py-1.5 rounded-md hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={save}
                className="text-sm px-4 py-1.5 rounded-md bg-primary text-primary-foreground"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {historyFor && history && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            setHistoryFor(null);
            setHistory(null);
          }}
        >
          <div
            className="w-full max-w-2xl max-h-[80vh] overflow-auto rounded-2xl border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold mb-4">Version history</h3>
            <ol className="space-y-2 text-sm">
              {history.map((h) => (
                <li key={h.id} className="rounded-md border border-border p-3">
                  <div className="flex justify-between text-xs text-muted-foreground mb-1">
                    <span>{h.action}</span>
                    <span>{new Date(h.ts).toLocaleString()}</span>
                  </div>
                  {h.diff ? (
                    <pre className="text-xs whitespace-pre-wrap">
                      {JSON.stringify(h.diff, null, 2)}
                    </pre>
                  ) : null}
                </li>
              ))}
              {history.length === 0 && <li className="text-muted-foreground">No history.</li>}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
