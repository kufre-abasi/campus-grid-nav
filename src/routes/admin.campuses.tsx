import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { api, auth } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import {
  buildGridCells,
  cellDegrees,
  gridCoverage,
  planGridExtension,
  edgeExtension,
  cellsToCsv,
  cellsToGeoJson,
  downloadText,
  deriveAreaCode,
  normalizeAreaCode,
  controlPointDrift,
  type GridSpec,
  type ExistingCell,
} from "@/lib/grid-builder";
import { backfillCampus, clearSpecCache } from "@/lib/auto-geocode";
import { GridJobsPanel } from "@/components/admin/GridJobsPanel";
import {
  Download,
  Eye,
  EyeOff,
  FileCode,
  GraduationCap,
  Layers,
  MapPin,
  Sparkles,
} from "lucide-react";

const GridAreaPicker = lazy(() => import("@/components/GridAreaPicker"));

export const Route = createFileRoute("/admin/campuses")({ staticData: { sitemap: false },
  ssr: false,
  head: () => ({
    meta: [
      { title: "Campuses · GeoGrid Admin" },
      {
        name: "description",
        content: "Create, extend, export and publish campus grids from the GeoGrid admin console.",
      },
      { property: "og:title", content: "Campuses · GeoGrid Admin" },
      {
        property: "og:description",
        content: "Create, extend, export and publish campus grids from the GeoGrid admin console.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CampusesPage,
});

interface Campus {
  id: string;
  name: string;
  address?: string | null;
  centerLat: number;
  centerLng: number;
  gridRows?: number;
  gridCols?: number;
  gridSizeM?: number;
  published?: boolean;
  publishedAt?: string | null;
  version?: number;
  updatedAt?: string | null;
  code?: string | null;
}

const DEFAULT_SPEC: GridSpec = {
  centerLat: 5.040782,
  centerLng: 7.976847,
  rows: 10,
  cols: 10,
  sizeM: 5,
  code: "UNIUYO-MC",
};

const campusSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Campus name must be at least 2 characters.")
      .max(120, "Campus name must be under 120 characters."),
    address: z.string().trim().max(300, "Address must be under 300 characters."),
    centerLat: z
      .number()
      .min(-90, "Latitude must be between -90 and 90.")
      .max(90, "Latitude must be between -90 and 90."),
    centerLng: z
      .number()
      .min(-180, "Longitude must be between -180 and 180.")
      .max(180, "Longitude must be between -180 and 180."),
    rows: z
      .number()
      .int()
      .min(1, "Grid needs at least one row.")
      .max(2000, "Rows must be 2000 or fewer."),
    cols: z
      .number()
      .int()
      .min(1, "Grid needs at least one column.")
      .max(2000, "Columns must be 2000 or fewer."),
    sizeM: z
      .number()
      .int()
      .min(5, "Cell size must be between 5 m and 1000 m.")
      .max(1000, "Cell size must be between 5 m and 1000 m."),
  })
  .refine((v) => v.rows * v.cols <= 1_000_000, {
    message: "Grid too large — keep it under 1,000,000 cells.",
  });

function CampusesPage() {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [spec, setSpec] = useState<GridSpec>(DEFAULT_SPEC);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [jobsKey, setJobsKey] = useState(0);

  /** null = create mode; otherwise we are extending an existing campus grid. */
  const [editing, setEditing] = useState<Campus | null>(null);
  const [existing, setExisting] = useState<ExistingCell[]>([]);
  const [confirming, setConfirming] = useState(false);

  const load = () =>
    api<Campus[]>("/campus")
      .then(setCampuses)
      .catch((e) => setErr(e.message));
  useEffect(() => {
    void load();
  }, []);

  const coverage = useMemo(() => gridCoverage(spec), [spec]);
  const cells = useMemo(() => (spec.rows * spec.cols <= 4000 ? buildGridCells(spec) : []), [spec]);
  const cellCount = spec.rows * spec.cols;
  const beforeSpec: GridSpec | null = editing
    ? {
        centerLat: editing.centerLat,
        centerLng: editing.centerLng,
        rows: editing.gridRows ?? spec.rows,
        cols: editing.gridCols ?? spec.cols,
        sizeM: editing.gridSizeM ?? spec.sizeM,
        code: spec.code,
      }
    : null;
  /** Edge-only growth is planned arithmetically and applied in the database. */
  const edges = beforeSpec ? edgeExtension(beforeSpec, spec) : null;
  const plan = useMemo(() => {
    if (!editing || !beforeSpec) return null;
    const e = beforeSpec ? edgeExtension(beforeSpec, spec) : null;
    if (e) {
      const oldCount = beforeSpec.rows * beforeSpec.cols;
      const renum = e.south || e.west || spec.code !== (editing.code || deriveAreaCode(editing.name)) ? oldCount : 0;
      const fake = (n: number) => ({ length: n }) as unknown as never[];
      return {
        inserts: fake(spec.rows * spec.cols - oldCount),
        updates: fake(renum),
        assignments: fake(oldCount),
        orphans: fake(0),
        unchanged: oldCount - renum,
      };
    }
    return planGridExtension(existing, spec);
  }, [editing, existing, spec]); // eslint-disable-line react-hooks/exhaustive-deps

  function num(v: string, fallback: number) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function validate(): string | null {
    const res = campusSchema.safeParse({ name, address, ...spec });
    return res.success ? null : (res.error.issues[0]?.message ?? "Invalid input.");
  }

  function openPreview() {
    const v = validate();
    if (v) {
      setErr(v);
      return;
    }
    setErr(null);
    setMsg(null);
    setConfirming(true);
  }

  /**
   * Insert cells, skipping any geocode that already exists for the campus.
   * The database also enforces uniqueness on (campusId, geocode), so this is a
   * friendly pre-check that reports conflicts instead of failing the batch.
   */
  async function insertCells(
    campusId: string,
    orgId: string | null,
    rows: ReturnType<typeof buildGridCells>,
  ) {
    const { data: taken, error: takenErr } = await supabase
      .from("grids")
      .select("geocode")
      .eq("campusId", campusId);
    if (takenErr) throw new Error(takenErr.message);
    const existingCodes = new Set((taken ?? []).map((r) => r.geocode));
    const fresh = rows.filter((c) => !existingCodes.has(c.geocode));
    const skipped = rows.length - fresh.length;

    const payload = fresh.map((c) => ({
      orgId,
      campusId,
      geocode: c.geocode,
      row: c.row,
      col: c.col,
      centerLat: c.centerLat,
      centerLng: c.centerLng,
    }));
    for (let i = 0; i < payload.length; i += 500) {
      const { error } = await supabase.from("grids").insert(payload.slice(i, i + 500) as never);
      if (error) throw new Error(error.message);
    }
    return { inserted: payload.length, skipped };
  }

  /** Create a brand new campus and seed its grid. */
  async function createCampus() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const campus = await api<{ id: string }>("/campus", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim() || null,
          centerLat: spec.centerLat,
          centerLng: spec.centerLng,
          gridRows: spec.rows,
          gridCols: spec.cols,
          gridSizeM: spec.sizeM,
          code: normalizeAreaCode(spec.code),
        }),
      });
      const res = await insertCells(campus.id, auth.orgId, cells);
      setMsg(
        `Created “${name.trim()}” with ${res.inserted} grid cells${res.skipped ? ` (${res.skipped} duplicate codes skipped)` : ""}. Publish it to make it visible to users.`,
      );

      setName("");
      setAddress("");
      setConfirming(false);
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  /** Extend / resize the grid of an existing campus, preserving cell metadata. */
  async function applyExtension() {
    const plan0 = plan;
    if (!editing || !plan0) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      if (edges && beforeSpec) {
        const drift = await controlDrift(editing.id, beforeSpec, spec);
        if (drift.length)
          throw new Error(
            `This change would move the grid off its control points (${drift.slice(0, 3).join(", ")}). Only add whole cells on the edges.`,
          );
        const { error } = await supabase.rpc("enqueue_grid_extension", {
          p_campus_id: editing.id,
          p_south: edges.south,
          p_west: edges.west,
          p_campus: {
            name: name.trim(),
            address: address.trim() || null,
            centerLat: spec.centerLat,
            centerLng: spec.centerLng,
            gridRows: spec.rows,
            gridCols: spec.cols,
            code: normalizeAreaCode(spec.code),
          },
        });
        if (error) throw new Error(error.message);
        setMsg("Grid update started in the background. Track its progress below.");
        setConfirming(false);
        setJobsKey((k) => k + 1);
        return;
      }
      // Re-plan against the live database rows so stale data can't cause code clashes.
      const fresh = await api<ExistingCell[]>(`/grids?campusId=${encodeURIComponent(editing.id)}&fields=id,geocode,row,col,centerLat,centerLng`);
      const plan = planGridExtension(fresh, spec);
      // Surveyed control points anchor the grid: refuse any change that would move their cells.
      const { data: controls } = await supabase
        .from("features")
        .select("name, geojson")
        .eq("campusId", editing.id)
        .eq("category", "control");
      const points = (controls ?? []).flatMap((f: any) => {
        const c = f.geojson?.geometry?.coordinates;
        return f.geojson?.geometry?.type === "Point" && Array.isArray(c)
          ? [{ name: f.name as string, lat: Number(c[1]), lng: Number(c[0]) }]
          : [];
      });
      const before: GridSpec = {
        ...spec,
        centerLat: editing.centerLat,
        centerLng: editing.centerLng,
        rows: editing.gridRows ?? spec.rows,
        cols: editing.gridCols ?? spec.cols,
        sizeM: editing.gridSizeM ?? spec.sizeM,
      };
      const drift = controlPointDrift(before, spec, points);
      if (drift.length)
        throw new Error(
          `This change would move the grid off its control points (${drift.slice(0, 3).join(", ")}${drift.length > 3 ? "…" : ""}). Only add whole cells on the edges.`,
        );
      const { data: result, error } = await supabase.rpc("apply_grid_extension", {
        p_campus_id: editing.id,
        p_orphan_ids: plan.orphans.map((cell) => cell.id),
        // Only cells whose code/position changes need rewriting; unchanged cells keep theirs.
        p_assignments: plan.updates.map((assignment) => ({
          id: assignment.id,
          geocode: assignment.to.geocode,
          row: assignment.to.row,
          col: assignment.to.col,
          centerLat: assignment.to.centerLat,
          centerLng: assignment.to.centerLng,
        })),
        p_inserts: plan.inserts.map((cell) => ({
          geocode: cell.geocode,
          row: cell.row,
          col: cell.col,
          centerLat: cell.centerLat,
          centerLng: cell.centerLng,
        })),
        p_campus: {
          name: name.trim(),
          address: address.trim() || null,
          centerLat: spec.centerLat,
          centerLng: spec.centerLng,
          gridRows: spec.rows,
          gridCols: spec.cols,
          gridSizeM: spec.sizeM,
          code: normalizeAreaCode(spec.code),
        },
      });
      if (error) throw new Error(error.message);
      const res = (result ?? {}) as { inserted?: number; assigned?: number; removed?: number };

      setMsg(
        `Grid updated: ${res.inserted ?? plan.inserts.length} added, ${plan.assignments.length} retained (${res.assigned ?? plan.updates.length} renumbered), ${res.removed ?? plan.orphans.length} removed.`,
      );

      setConfirming(false);
      // Grid geometry changed — re-assign every record to its new cell.
      clearSpecCache(editing.id);
      await backfillCampus(editing.id);
      await loadExisting(editing.id);
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadExisting(campusId: string) {
    const rows = await api<ExistingCell[]>(`/grids?campusId=${encodeURIComponent(campusId)}&fields=id,geocode,row,col,centerLat,centerLng`);
    setExisting(rows);
  }

  async function startEdit(c: Campus) {
    setErr(null);
    setMsg(null);
    setEditing(c);
    setName(c.name);
    setAddress(c.address ?? "");
    setSpec({
      centerLat: c.centerLat,
      centerLng: c.centerLng,
      rows: c.gridRows ?? 10,
      cols: c.gridCols ?? 10,
      sizeM: c.gridSizeM ?? 50,
      code: c.code || deriveAreaCode(c.name),
    });
    // Big grids are extended arithmetically; only small ones need every cell row.
    setExisting([]);
    if ((c.gridRows ?? 10) * (c.gridCols ?? 10) <= 20000)
      await loadExisting(c.id).catch((e) => setErr(e.message));
  }

  function cancelEdit() {
    setEditing(null);
    setExisting([]);
    setName("");
    setAddress("");
    setSpec(DEFAULT_SPEC);
  }

  /** Publish / unpublish: published campuses are readable by every visitor. Versioned + audited. */
  async function togglePublish(c: Campus) {
    setErr(null);
    setMsg(null);
    const next = !c.published;
    try {
      const row = await api<{ version: number }>(`/campus/${c.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          published: next,
          publishedAt: next ? new Date().toISOString() : null,
        }),
      });
      setMsg(
        next
          ? `“${c.name}” is now live for users (v${row.version}) — grid, buildings and features included.`
          : `“${c.name}” unpublished (v${row.version}).`,
      );
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  /**
   * Re-run automatic cell assignment across a campus: every building and
   * feature is stamped with the cell it sits in, and any cell that holds data
   * but has no row yet is created.
   */
  async function autoGeocode(c: Campus) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      clearSpecCache(c.id);
      const res = await backfillCampus(c.id);
      setMsg(
        `${c.name}: ${res.assigned} record(s) auto-assigned, ${res.cellsCreated} new cell(s) created` +
          (res.offGrid ? `, ${res.offGrid} outside the grid area.` : "."),
      );
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function exportCells(fmt: "csv" | "geojson", label = name.trim() || "campus") {
    const slug =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "campus";
    if (fmt === "csv") downloadText(`${slug}-grid.csv`, cellsToCsv(cells), "text/csv");
    else
      downloadText(
        `${slug}-grid.geojson`,
        JSON.stringify(cellsToGeoJson(cells, label), null, 2),
        "application/geo+json",
      );
  }

  async function exportCampusCells(c: Campus, fmt: "csv" | "geojson") {
    try {
      // Cells are deterministic from the campus spec — no need to download them.
      const merged = buildGridCells({
        centerLat: c.centerLat,
        centerLng: c.centerLng,
        rows: c.gridRows ?? 10,
        cols: c.gridCols ?? 10,
        sizeM: c.gridSizeM ?? 5,
        code: c.code || deriveAreaCode(c.name),
      });
      const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (fmt === "csv") downloadText(`${slug}-grid.csv`, cellsToCsv(merged), "text/csv");
      else
        downloadText(
          `${slug}-grid.geojson`,
          JSON.stringify(cellsToGeoJson(merged, c.name)),
          "application/geo+json",
        );
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Campuses</h2>
        <p className="text-sm text-muted-foreground">
          Define a campus, drag the grid to cover the area, preview the cells before seeding, then
          publish it so users see the grid, buildings and map-editor features.
        </p>
      </div>

      {err && <p className="text-sm text-destructive">{err}</p>}
      {msg && <p className="text-sm text-primary">{msg}</p>}
      <GridJobsPanel
        campusNames={Object.fromEntries(campuses.map((c) => [c.id, c.name]))}
        refreshKey={jobsKey}
        onCompleted={() => {
          setEditing(null);
          load();
        }}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
        <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
          {editing && (
            <div className="flex items-center justify-between rounded-md bg-secondary/50 px-2 py-1.5 text-xs">
              <span>
                Extending <strong>{editing.name}</strong>
              </span>
              <button onClick={cancelEdit} className="text-primary hover:underline">
                Cancel
              </button>
            </div>
          )}
          <label className="block">
            <span className="text-muted-foreground">Campus name</span>
            <input
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              placeholder="University of Uyo — Main Campus"
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
            />
          </label>
          <label className="block">
            <span className="text-muted-foreground">Study area code</span>
            <input
              value={spec.code ?? ""}
              maxLength={24}
              onChange={(e) => setSpec({ ...spec, code: e.target.value.toUpperCase() })}
              onBlur={() => setSpec((s) => ({ ...s, code: normalizeAreaCode(s.code) }))}
              placeholder="UNIUYO-MC"
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 font-mono"
            />
            <span className="mt-1 block text-xs text-muted-foreground">
              Prefix for every cell code — e.g. {normalizeAreaCode(spec.code)}-A01.
            </span>
          </label>
          <label className="block">
            <span className="text-muted-foreground">Base address</span>
            <textarea
              value={address}
              maxLength={300}
              rows={2}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="2XRG+CRM, Uyo 520101, Akwa Ibom, Nigeria"
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-muted-foreground">Centroid lat</span>
              <input
                type="number"
                step="0.000001"
                value={spec.centerLat}
                disabled={!!editing}
                title={editing ? "Centroid is locked while extending — the grid stays in place" : undefined}
                onChange={(e) =>
                  setSpec({ ...spec, centerLat: num(e.target.value, spec.centerLat) })
                }
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-muted-foreground">Centroid lng</span>
              <input
                type="number"
                step="0.000001"
                value={spec.centerLng}
                disabled={!!editing}
                title={editing ? "Centroid is locked while extending — the grid stays in place" : undefined}
                onChange={(e) =>
                  setSpec({ ...spec, centerLng: num(e.target.value, spec.centerLng) })
                }
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
              />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="text-muted-foreground">Rows</span>
              <input
                type="number"
                min={1}
                value={spec.rows}
                onChange={(e) =>
                  setSpec({
                    ...spec,
                    rows: Math.max(1, Math.round(num(e.target.value, spec.rows))),
                  })
                }
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-muted-foreground">Cols</span>
              <input
                type="number"
                min={1}
                value={spec.cols}
                onChange={(e) =>
                  setSpec({
                    ...spec,
                    cols: Math.max(1, Math.round(num(e.target.value, spec.cols))),
                  })
                }
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-muted-foreground">Cell (m)</span>
              <input
                type="number"
                min={5}
                max={1000}
                disabled={!!editing}
                title={editing ? "Cell size is locked while extending so existing cells keep their size" : undefined}
                value={spec.sizeM}
                onChange={(e) =>
                  setSpec({
                    ...spec,
                    sizeM: Math.max(5, Math.round(num(e.target.value, spec.sizeM))),
                  })
                }
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
              />
            </label>
          </div>
          {editing && <ExtendControls spec={spec} setSpec={setSpec} />}
          <p className="text-xs text-muted-foreground">
            {cellCount} cells · {coverage.widthM} m × {coverage.heightM} m coverage (
            {cells[0]?.geocode ?? "—"} – {cells[cells.length - 1]?.geocode ?? "—"})
          </p>

          {editing && plan && (
            <p className="rounded-md bg-secondary/40 p-2 text-xs text-muted-foreground">
              Extension plan: <strong className="text-foreground">{plan.inserts.length}</strong> new
              · <strong className="text-foreground">{plan.updates.length}</strong> renumbered ·{" "}
              <strong className="text-foreground">{plan.orphans.length}</strong> dropped ·{" "}
              {plan.unchanged} unchanged
            </p>
          )}

          <button
            onClick={openPreview}
            disabled={busy}
            className="w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
          >
            {editing ? "Preview grid extension" : "Preview & seed grid"}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => exportCells("csv")}
              className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted"
            >
              Export CSV
            </button>
            <button
              onClick={() => exportCells("geojson")}
              className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted"
            >
              Export GeoJSON
            </button>
          </div>
        </div>

        <div className="h-[460px] overflow-hidden rounded-xl border border-border">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Loading map…
              </div>
            }
          >
            <GridAreaPicker spec={spec} onChange={setSpec} lockCenter={!!editing} />
          </Suspense>
        </div>
      </div>

      {/* Preview & confirm */}
      {confirming && (
        <div
          className="fixed inset-0 z-[3000] grid place-items-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg space-y-3 rounded-xl border border-border bg-card p-5 text-sm shadow-xl">
            <h3 className="text-base font-semibold">
              {editing ? `Extend ${editing.name}` : `Seed “${name.trim()}”`}
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <Info label="Cells" value={String(cellCount)} />
              <Info label="Coverage" value={`${coverage.widthM} m × ${coverage.heightM} m`} />
              <Info label="Cell size" value={`${spec.sizeM} m`} />
              <Info
                label="Centroid"
                value={`${spec.centerLat.toFixed(6)}, ${spec.centerLng.toFixed(6)}`}
              />
              <Info
                label="Codes"
                value={`${cells[0]?.geocode ?? "—"} – ${cells[cells.length - 1]?.geocode ?? "—"}`}
              />
              <Info label="Address" value={address.trim() || "—"} />
            </div>
            {editing && plan && (
              <div className="rounded-md border border-border bg-background/50 p-2 text-xs">
                <div>
                  Adding <strong>{plan.inserts.length}</strong> new cells
                </div>
                <div>
                  Renumbering <strong>{plan.updates.length}</strong> existing cells (labels and
                  notes are kept)
                </div>
                <div>
                  Removing <strong>{plan.orphans.length}</strong> cells now outside the area
                </div>
              </div>
            )}
            <div className="max-h-40 overflow-auto rounded-md border border-border bg-background/50 p-2 font-mono text-[11px]">
              {cells.slice(0, 40).map((c) => (
                <div key={c.geocode}>
                  {c.geocode} · r{c.row + 1}c{c.col + 1} · {c.centerLat.toFixed(6)},{" "}
                  {c.centerLng.toFixed(6)}
                </div>
              ))}
              {cells.length > 40 && <div className="opacity-60">…and {cells.length - 40} more</div>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                onClick={() => exportCells("csv")}
                className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted"
              >
                Export CSV
              </button>
              <button
                onClick={() => setConfirming(false)}
                className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={editing ? applyExtension : createCampus}
                disabled={busy}
                className="rounded-md bg-primary px-4 py-1.5 text-xs text-primary-foreground disabled:opacity-60"
              >
                {busy ? "Working…" : editing ? "Confirm extension" : "Confirm & seed"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border/50 bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/40">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Campus & Code</th>
                <th className="px-4 py-3 text-left font-semibold">Base Address</th>
                <th className="px-4 py-3 text-right font-semibold">Centroid Coordinate</th>
                <th className="px-4 py-3 text-right font-semibold">Grid Geometry</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {campuses.map((c) => (
                <tr key={c.id} className="hover:bg-muted/20 transition-colors align-top">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <GraduationCap className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-foreground text-xs">{c.name}</div>
                        <div className="font-mono text-[10px] text-muted-foreground mt-0.5">
                          {c.code ?? "NO-CODE"}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3 text-muted-foreground max-w-[200px] truncate">
                    {c.address ? (
                      <span title={c.address}>{c.address}</span>
                    ) : (
                      <span className="opacity-40">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3 text-right font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {c.centerLat.toFixed(6)}, {c.centerLng.toFixed(6)}
                  </td>

                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <span className="font-mono font-medium text-[11px] bg-secondary/80 px-2 py-0.5 rounded border border-border/40">
                      {c.gridRows ?? 10}×{c.gridCols ?? 10} @ {c.gridSizeM ?? 5}m
                    </span>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                        c.published
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${c.published ? "bg-emerald-500" : "bg-amber-500"}`}
                      />
                      <span>{c.published ? "Published" : "Draft"}</span>
                    </span>
                    <div className="mt-1 text-[10px] text-muted-foreground">
                      v{c.version ?? 1}
                      {c.publishedAt ? ` · live ${new Date(c.publishedAt).toLocaleDateString()}` : ""}
                    </div>
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap justify-end gap-1.5 text-xs">
                      <button
                        onClick={() => startEdit(c)}
                        className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors shadow-2xs"
                      >
                        <Layers className="h-3 w-3 text-primary" />
                        <span>Extend</span>
                      </button>
                      <button
                        onClick={() => togglePublish(c)}
                        className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors shadow-2xs"
                      >
                        {c.published ? (
                          <>
                            <EyeOff className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                            <span>Unpublish</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            <span>Publish</span>
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => autoGeocode(c)}
                        className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors shadow-2xs"
                        title="Re-assign every building and feature to its coordinate grid cell"
                      >
                        <Sparkles className="h-3 w-3 text-primary" />
                        <span>Geocode</span>
                      </button>
                      <button
                        onClick={() => exportCampusCells(c, "csv")}
                        className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shadow-2xs"
                        title="Export CSV"
                      >
                        <Download className="h-3 w-3" />
                        <span>CSV</span>
                      </button>
                      <button
                        onClick={() => exportCampusCells(c, "geojson")}
                        className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shadow-2xs"
                        title="Export GeoJSON"
                      >
                        <FileCode className="h-3 w-3" />
                        <span>GeoJSON</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {campuses.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <GraduationCap className="h-8 w-8 text-muted-foreground/40" />
                      <p className="font-semibold text-sm text-foreground">No campuses seeded yet</p>
                      <p className="text-xs max-w-sm">
                        Use the interactive form on the left to set campus center coordinates and seed
                        your initial grid.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-background/40 px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="truncate">{value}</div>
    </div>
  );
}

/** Names of surveyed control points whose cell centre would move. */
async function controlDrift(campusId: string, before: GridSpec, after: GridSpec) {
  const { data: controls } = await supabase
    .from("features")
    .select("name, geojson")
    .eq("campusId", campusId)
    .eq("category", "control");
  const points = (controls ?? []).flatMap((f: any) => {
    const c = f.geojson?.geometry?.coordinates;
    return f.geojson?.geometry?.type === "Point" && Array.isArray(c)
      ? [{ name: f.name as string, lat: Number(c[1]), lng: Number(c[0]) }]
      : [];
  });
  return controlPointDrift(before, after, points);
}

/**
 * Grow the grid outward by whole cells on any side. Cell size stays fixed and
 * the centroid shifts by half a cell per added row/column, so every existing
 * cell keeps its exact position on the ground.
 */
function ExtendControls({
  spec,
  setSpec,
}: {
  spec: GridSpec;
  setSpec: (s: GridSpec) => void;
}) {
  const [n, setN] = useState(1);
  const grow = (side: "N" | "S" | "E" | "W") => {
    const { dLat, dLng } = cellDegrees(spec);
    const k = Math.max(1, Math.round(n));
    if (side === "N") setSpec({ ...spec, rows: spec.rows + k, centerLat: spec.centerLat + (k * dLat) / 2 });
    if (side === "S") setSpec({ ...spec, rows: spec.rows + k, centerLat: spec.centerLat - (k * dLat) / 2 });
    if (side === "E") setSpec({ ...spec, cols: spec.cols + k, centerLng: spec.centerLng + (k * dLng) / 2 });
    if (side === "W") setSpec({ ...spec, cols: spec.cols + k, centerLng: spec.centerLng - (k * dLng) / 2 });
  };
  const btn = "rounded-md border border-border px-2 py-1 text-xs hover:bg-muted";
  return (
    <div className="space-y-2 rounded-md border border-dashed border-border p-2">
      <p className="text-xs text-muted-foreground">
        Add coverage without changing the {spec.sizeM} m cell size — existing cells stay where they are.
      </p>
      <label className="flex items-center gap-2 text-xs">
        Cells to add
        <input
          type="number"
          min={1}
          value={n}
          onChange={(e) => setN(Math.max(1, parseInt(e.target.value) || 1))}
          className="w-16 rounded-md border border-border bg-background px-2 py-1"
        />
      </label>
      <div className="grid grid-cols-4 gap-1">
        <button type="button" className={btn} onClick={() => grow("N")}>+ North</button>
        <button type="button" className={btn} onClick={() => grow("S")}>+ South</button>
        <button type="button" className={btn} onClick={() => grow("E")}>+ East</button>
        <button type="button" className={btn} onClick={() => grow("W")}>+ West</button>
      </div>
    </div>
  );
}
