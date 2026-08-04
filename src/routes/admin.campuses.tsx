import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { api, auth } from "@/lib/api";
import { buildGridCells, gridCoverage, type GridSpec } from "@/lib/grid-builder";

const GridAreaPicker = lazy(() => import("@/components/GridAreaPicker"));

export const Route = createFileRoute("/admin/campuses")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Campuses · GeoGrid Admin" },
      { name: "description", content: "Create campuses with a centroid, base address and a drag-to-place grid." },
      { property: "og:title", content: "Campuses · GeoGrid Admin" },
      { property: "og:description", content: "Create campuses with a centroid, base address and a drag-to-place grid." },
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
}

const DEFAULT_SPEC: GridSpec = {
  centerLat: 5.040782,
  centerLng: 7.976847,
  rows: 10,
  cols: 10,
  sizeM: 50,
};

function CampusesPage() {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [spec, setSpec] = useState<GridSpec>(DEFAULT_SPEC);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => api<Campus[]>("/campus").then(setCampuses).catch((e) => setErr(e.message));
  useEffect(() => { void load(); }, []);

  const coverage = useMemo(() => gridCoverage(spec), [spec]);
  const cellCount = spec.rows * spec.cols;

  function num(v: string, fallback: number) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function validate(): string | null {
    if (!name.trim()) return "Campus name is required.";
    if (name.trim().length > 120) return "Campus name must be under 120 characters.";
    if (address.length > 300) return "Address must be under 300 characters.";
    if (spec.centerLat < -90 || spec.centerLat > 90) return "Latitude must be between -90 and 90.";
    if (spec.centerLng < -180 || spec.centerLng > 180) return "Longitude must be between -180 and 180.";
    if (spec.rows < 1 || spec.cols < 1) return "Grid needs at least one row and column.";
    if (cellCount > 4000) return "Grid too large — keep it under 4000 cells.";
    if (spec.sizeM < 5 || spec.sizeM > 1000) return "Cell size must be between 5 m and 1000 m.";
    return null;
  }

  async function create() {
    const v = validate();
    if (v) { setErr(v); return; }
    setErr(null); setMsg(null); setBusy(true);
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
        }),
      });

      const { supabase } = await import("@/integrations/supabase/client");
      const orgId = auth.orgId;
      const cells = buildGridCells(spec).map((c) => ({
        orgId,
        campusId: campus.id,
        geocode: c.geocode,
        row: c.row,
        col: c.col,
        centerLat: c.centerLat,
        centerLng: c.centerLng,
      }));
      for (let i = 0; i < cells.length; i += 500) {
        const { error } = await supabase.from("grids").insert(cells.slice(i, i + 500) as never);
        if (error) throw new Error(error.message);
      }

      setMsg(`Created “${name.trim()}” with ${cells.length} grid cells.`);
      setName(""); setAddress("");
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function useCampus(c: Campus) {
    setSpec({
      centerLat: c.centerLat,
      centerLng: c.centerLng,
      rows: c.gridRows ?? 10,
      cols: c.gridCols ?? 10,
      sizeM: c.gridSizeM ?? 50,
    });
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Campuses</h2>
        <p className="text-sm text-muted-foreground">
          Enter the campus details, then drag the grid on the map to cover the area — cells are generated automatically.
        </p>
      </div>

      {err && <p className="text-sm text-destructive">{err}</p>}
      {msg && <p className="text-sm text-primary">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
        <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
          <label className="block">
            <span className="text-muted-foreground">Campus name</span>
            <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)}
              placeholder="University of Uyo — Main Campus"
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5" />
          </label>
          <label className="block">
            <span className="text-muted-foreground">Base address</span>
            <textarea value={address} maxLength={300} rows={2} onChange={(e) => setAddress(e.target.value)}
              placeholder="2XRG+CRM, Uyo 520101, Akwa Ibom, Nigeria"
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-muted-foreground">Centroid lat</span>
              <input type="number" step="0.000001" value={spec.centerLat}
                onChange={(e) => setSpec({ ...spec, centerLat: num(e.target.value, spec.centerLat) })}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5" />
            </label>
            <label className="block">
              <span className="text-muted-foreground">Centroid lng</span>
              <input type="number" step="0.000001" value={spec.centerLng}
                onChange={(e) => setSpec({ ...spec, centerLng: num(e.target.value, spec.centerLng) })}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5" />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="text-muted-foreground">Rows</span>
              <input type="number" min={1} value={spec.rows}
                onChange={(e) => setSpec({ ...spec, rows: Math.max(1, Math.round(num(e.target.value, spec.rows))) })}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5" />
            </label>
            <label className="block">
              <span className="text-muted-foreground">Cols</span>
              <input type="number" min={1} value={spec.cols}
                onChange={(e) => setSpec({ ...spec, cols: Math.max(1, Math.round(num(e.target.value, spec.cols))) })}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5" />
            </label>
            <label className="block">
              <span className="text-muted-foreground">Cell (m)</span>
              <input type="number" min={5} max={1000} value={spec.sizeM}
                onChange={(e) => setSpec({ ...spec, sizeM: Math.max(5, Math.round(num(e.target.value, spec.sizeM))) })}
                className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5" />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            {cellCount} cells · {coverage.widthM} m × {coverage.heightM} m coverage (SQ1–SQ{cellCount})
          </p>
          <button onClick={create} disabled={busy}
            className="w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60">
            {busy ? "Creating…" : "Create campus & seed grid"}
          </button>
        </div>

        <div className="h-[460px] overflow-hidden rounded-xl border border-border">
          <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading map…</div>}>
            <GridAreaPicker spec={spec} onChange={setSpec} />
          </Suspense>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Campus</th>
              <th className="px-3 py-2 text-left">Address</th>
              <th className="px-3 py-2 text-right">Centroid</th>
              <th className="px-3 py-2 text-right">Grid</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {campuses.map((c) => (
              <tr key={c.id} className="border-t border-border">
                <td className="px-3 py-2">{c.name}</td>
                <td className="px-3 py-2 text-muted-foreground">{c.address ?? "—"}</td>
                <td className="px-3 py-2 text-right font-mono text-xs">
                  {c.centerLat.toFixed(6)}, {c.centerLng.toFixed(6)}
                </td>
                <td className="px-3 py-2 text-right">
                  {(c.gridRows ?? 10)}×{(c.gridCols ?? 10)} @ {(c.gridSizeM ?? 50)}m
                </td>
                <td className="px-3 py-2 text-right">
                  <button onClick={() => useCampus(c)} className="text-xs text-primary hover:underline">
                    Load on map
                  </button>
                </td>
              </tr>
            ))}
            {campuses.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">No campuses yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
