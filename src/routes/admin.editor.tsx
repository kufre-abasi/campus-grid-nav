import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { api, auth } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { buildGridCells, deriveAreaCode, gridCoverage, type GridSpec } from "@/lib/grid-builder";
import GridAreaPicker from "@/components/GridAreaPicker";
import { backfillCampus, clearSpecCache, populateCellLabels } from "@/lib/auto-geocode";
import type { Grid as MapGrid } from "@/lib/campus-data";
import type { DrawMode, DrawnFeature } from "@/components/CampusMap";
import { type BasemapId } from "@/lib/basemaps";
import BasemapPicker from "@/components/BasemapPicker";
import { DEFAULT_FEATURE_COLOR, validFeatureColor } from "@/lib/feature-colors";
import { controlPointOrder } from "@/lib/control-point-display";
import { Button } from "@/components/ui/button";
import { Grid3x3, Loader2, MapPin, Route as RouteIcon, Shapes, Trash2, Undo2, X } from "lucide-react";

const CampusMap = lazy(() => import("@/components/CampusMap"));

export const Route = createFileRoute("/admin/editor")({ staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Map editor · Admin · GeoGrid" },
      {
        name: "description",
        content: "Draw and manage points, lines, polygons and buildings on the campus map.",
      },
      { property: "og:title", content: "Map editor · Admin · GeoGrid" },
      { property: "og:description", content: "Manage campus buildings, named control points and map features." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EditorPage,
});

/** History entry for undo — either a pending-vertex removal or a hard-delete of a saved row. */
type UndoAction =
  | { kind: "vertex" }
  | { kind: "feature"; id: string }
  | { kind: "building"; id: string };

interface Campus {
  id: string;
  name: string;
  centerLat: number;
  centerLng: number;
  gridRows?: number;
  gridCols?: number;
  gridSizeM?: number;
}
interface GridRow {
  id: string;
  geocode: string;
  row: number;
  col: number;
  centerLat: number;
  centerLng: number;
}
interface FeatureRow {
  id: string;
  name: string;
  type: "POINT" | "LINE" | "POLYGON";
  category: string;
  color?: string | null;
  geojson: { type: string; coordinates?: any; geometry?: { type: string; coordinates: any } };
}
interface BuildingRow {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
}

const DRAW_TO_TYPE: Record<Exclude<DrawMode, "none">, FeatureRow["type"]> = {
  point: "POINT",
  line: "LINE",
  polygon: "POLYGON",
};

function toGeoJSON(mode: Exclude<DrawMode, "none">, coords: [number, number][]) {
  const lnglat = coords.map(([lat, lng]) => [lng, lat]);
  if (mode === "point") return { type: "Point", coordinates: lnglat[0] };
  if (mode === "line") return { type: "LineString", coordinates: lnglat };
  return { type: "Polygon", coordinates: [[...lnglat, lnglat[0]]] };
}

function fromGeoJSON(gj: FeatureRow["geojson"]): [number, number][] {
  const geometry = gj?.type === "Feature" ? gj.geometry : gj;
  if (!geometry?.coordinates) return [];
  if (geometry.type === "Point") return [[geometry.coordinates[1], geometry.coordinates[0]]];
  if (geometry.type === "LineString")
    return (geometry.coordinates as [number, number][]).map(([x, y]) => [y, x]);
  if (geometry.type === "Polygon")
    return (geometry.coordinates[0] as [number, number][]).map(([x, y]) => [y, x]);
  return [];
}

function EditorPage() {
  const { theme } = useTheme();
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [campusId, setCampusId] = useState<string>("");
  const [features, setFeatures] = useState<FeatureRow[]>([]);
  const [buildings, setBuildings] = useState<BuildingRow[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [basemap, setBasemap] = useState<BasemapId>("default");
  const [drawMode, setDrawMode] = useState<DrawMode>("none");
  const [pending, setPending] = useState<[number, number][]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Custom");
  const [color, setColor] = useState(DEFAULT_FEATURE_COLOR);
  const [colorTarget, setColorTarget] = useState<string | null>(null);
  const [existingColor, setExistingColor] = useState(DEFAULT_FEATURE_COLOR);
  const [mode, setMode] = useState<"feature" | "building" | "grid">("feature");
  const [gridSpec, setGridSpec] = useState<GridSpec | null>(null);
  const [gridNote, setGridNote] = useState<string | null>(null);
  const [buildingLoc, setBuildingLoc] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);

  const campus = campuses.find((c) => c.id === campusId) ?? null;

  useEffect(() => {
    api<Campus[]>("/campus")
      .then((c) => {
        setCampuses(c);
        if (c[0]) setCampusId(c[0].id);
      })
      .catch((e) => setErr(e.message));
  }, [auth.orgId]);

  const reload = () => {
    if (!campusId) {
      setFeatures([]);
      setBuildings([]);
      return;
    }
    Promise.all([
      api<FeatureRow[]>(`/features?campusId=${campusId}`),
      api<BuildingRow[]>(`/buildings?campusId=${campusId}`),
    ])
      .then(([f, b]) => {
        setFeatures(f);
        setBuildings(b);
      })
      .catch((e) => setErr(e.message));
  };
  useEffect(reload, [campusId]);

  useEffect(() => setColorTarget(null), [campusId]);

  // Keep the grid-tracing spec in step with the selected campus.
  useEffect(() => {
    if (!campus) return setGridSpec(null);
    setGridSpec({
      centerLat: campus.centerLat,
      centerLng: campus.centerLng,
      rows: campus.gridRows ?? 10,
      cols: campus.gridCols ?? 10,
      sizeM: campus.gridSizeM ?? 50,
      code: (campus as { code?: string | null }).code || deriveAreaCode(campus.name),
    });
  }, [campusId, campus?.centerLat, campus?.centerLng, campus?.gridRows, campus?.gridCols, campus?.gridSizeM]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Save the traced area on the campus, materialise its cells and name them. */
  async function saveGridArea() {
    if (!gridSpec || !campusId) return;
    setBusy(true);
    setGridNote(null);
    try {
      await api(`/campus/${campusId}`, {
        method: "PATCH",
        body: JSON.stringify({
          centerLat: gridSpec.centerLat,
          centerLng: gridSpec.centerLng,
          gridRows: gridSpec.rows,
          gridCols: gridSpec.cols,
          gridSizeM: gridSpec.sizeM,
        }),
      });
      clearSpecCache(campusId);
      const res = await backfillCampus(campusId);
      const labelled = await populateCellLabels(campusId);
      setGridNote(`${res.cellsCreated} cell(s) created, ${labelled} named`);
      setCampuses((cs) =>
        cs.map((c) =>
          c.id === campusId
            ? {
                ...c,
                centerLat: gridSpec.centerLat,
                centerLng: gridSpec.centerLng,
                gridRows: gridSpec.rows,
                gridCols: gridSpec.cols,
                gridSizeM: gridSpec.sizeM,
              }
            : c,
        ),
      );
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Grid rectangles for the selected campus (cell size drives the bounds). */
  // Cells are deterministic from the campus spec, so they are built locally
  // instead of downloading every row of a large 5 m grid.
  const gridsForMap: MapGrid[] = useMemo(() => {
    if (!campus) return [];
    return buildGridCells({
      centerLat: campus.centerLat,
      centerLng: campus.centerLng,
      rows: campus.gridRows ?? 10,
      cols: campus.gridCols ?? 10,
      sizeM: campus.gridSizeM ?? 5,
      code: (campus as { code?: string | null }).code || deriveAreaCode(campus.name),
    }).map((c) => ({ ...c, id: c.geocode }));
  }, [campus]);

  function onMapClick(lat: number, lng: number) {
    setErr(null);
    if (mode === "building") {
      setBuildingLoc([lat, lng]);
      return;
    }
    if (drawMode === "none") return;
    if (drawMode === "point") setPending([[lat, lng]]);
    else {
      setPending((p) => [...p, [lat, lng]]);
      setUndoStack((s) => [...s, { kind: "vertex" }]);
    }
  }

  const undo = useCallback(async () => {
    setUndoStack((stack) => {
      const last = stack[stack.length - 1];
      if (!last) return stack;
      const next = stack.slice(0, -1);
      if (last.kind === "vertex") {
        setPending((p) => p.slice(0, -1));
      } else if (last.kind === "feature") {
        void api(`/features/${last.id}`, { method: "DELETE" })
          .then(reload)
          .catch((e) => setErr(e.message));
      } else if (last.kind === "building") {
        void api(`/buildings/${last.id}`, { method: "DELETE" })
          .then(reload)
          .catch((e) => setErr(e.message));
      }
      return next;
    });
  }, [campusId]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        void undo();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo]);

  async function saveFeature() {
    if (drawMode === "none" || pending.length === 0 || !campusId) return;
    setBusy(true);
    setErr(null);
    try {
      const created = await api<{ id: string }>("/features", {
        method: "POST",
        body: JSON.stringify({
          campusId,
          type: DRAW_TO_TYPE[drawMode],
          name: name || `Feature ${features.length + 1}`,
          category: category || "Custom",
          color,
          geojson: toGeoJSON(drawMode, pending),
        }),
      });
      // Collapse any vertex-undos for the pending stroke and push a single
      // "undo saved feature" entry that hard-deletes it via the API.
      setUndoStack((s) => [
        ...s.filter((x) => x.kind !== "vertex"),
        { kind: "feature", id: created.id },
      ]);
      setPending([]);
      setName("");
      setDrawMode("none");
      reload();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveBuilding() {
    if (!buildingLoc || !campusId) return;
    setBusy(true);
    setErr(null);
    try {
      const created = await api<{ id: string }>("/buildings", {
        method: "POST",
        body: JSON.stringify({
          campusId,
          name: name || `Building ${buildings.length + 1}`,
          category: category || "Facility",
          lat: buildingLoc[0],
          lng: buildingLoc[1],
        }),
      });
      setUndoStack((s) => [...s, { kind: "building", id: created.id }]);
      setBuildingLoc(null);
      setName("");
      reload();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function delFeature(id: string) {
    if (!confirm("Delete this feature?")) return;
    await api(`/features/${id}`, { method: "DELETE" });
    reload();
  }

  async function saveFeatureColor(id: string, value: string | null) {
    if (value !== null && !validFeatureColor(value)) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/features/${id}`, { method: "PATCH", body: JSON.stringify({ color: value }) });
      setColorTarget(null);
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function delBuilding(id: string) {
    if (!confirm("Delete this building?")) return;
    await api(`/buildings/${id}`, { method: "DELETE" });
    reload();
  }

  const drawnForMap: DrawnFeature[] = features.map((f) => ({
    id: f.id,
    type: f.type.toLowerCase() as DrawnFeature["type"],
    name: f.name,
    category: f.category,
    color: f.color,
    controlOrder: controlPointOrder(f.geojson),
    coords: fromGeoJSON(f.geojson),
  }));

  const previewBuildings = buildingLoc
    ? [
        {
          id: "__preview",
          name: name || "New building",
          category: category || "Facility",
          lat: buildingLoc[0],
          lng: buildingLoc[1],
        } as any,
      ]
    : [];

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <span>Spatial Map Authoring</span>
            <span className="rounded-full bg-primary/15 text-primary px-2.5 py-0.5 text-xs font-semibold">
              Live Canvas
            </span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Draw named control points, footpaths, building polygons, and align 5m metric geocoding grids
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-card px-2.5 py-1.5 font-medium cursor-pointer shadow-2xs">
            <input
              type="checkbox"
              checked={showGrid}
              onChange={(e) => setShowGrid(e.target.checked)}
              className="rounded accent-primary"
            />
            <Grid3x3 className="h-3.5 w-3.5 text-primary" />
            <span>Grid ({gridsForMap.length} cells)</span>
          </label>

          <BasemapPicker value={basemap} onChange={setBasemap} />

          <div className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-card px-2.5 py-1.5 shadow-2xs">
            <span className="text-muted-foreground font-medium">Campus:</span>
            <select
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              className="bg-transparent font-semibold text-foreground focus:outline-none cursor-pointer"
            >
              {campuses.length === 0 && <option value="">No campuses yet</option>}
              {campuses.map((c) => (
                <option key={c.id} value={c.id} className="bg-card text-foreground">
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {err && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
          <span>{err}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* Toolbox */}
        <aside className="space-y-3 rounded-xl border border-border/60 bg-card p-3.5 shadow-2xs">
          <div className="flex gap-1 rounded-lg bg-muted/60 p-1 text-xs">
            <button
              onClick={() => setMode("feature")}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-semibold transition-all ${
                mode === "feature"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Shapes className="h-3.5 w-3.5" />
              <span>Feature</span>
            </button>
            <button
              onClick={() => setMode("building")}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-semibold transition-all ${
                mode === "building"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>Building</span>
            </button>
            <button
              onClick={() => setMode("grid")}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-semibold transition-all ${
                mode === "grid"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" />
              <span>Grid</span>
            </button>
          </div>

          {mode === "grid" && gridSpec && (
            <div className="space-y-3 text-sm">
              <p className="text-xs text-muted-foreground">
                Click or drag on the map to move the grid, drag the corner handle to resize. Cells
                are created and named from whatever falls inside.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["Rows", "rows"],
                    ["Columns", "cols"],
                    ["Cell (m)", "sizeM"],
                  ] as const
                ).map(([label, key]) => (
                  <label key={key} className="flex flex-col text-xs">
                    <span className="mb-1 text-muted-foreground font-medium">{label}</span>
                    <input
                      type="number"
                      min={1}
                      value={gridSpec[key]}
                      onChange={(e) =>
                        setGridSpec({ ...gridSpec, [key]: Math.max(1, Number(e.target.value)) })
                      }
                      className="rounded-lg border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground font-mono">
                {gridSpec.rows * gridSpec.cols} cells ·{" "}
                {gridCoverage(gridSpec).widthM.toFixed(0)}m ×{" "}
                {gridCoverage(gridSpec).heightM.toFixed(0)}m
              </p>
              <button
                onClick={saveGridArea}
                disabled={busy}
                className="w-full rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-all disabled:opacity-50"
              >
                {busy ? "Saving…" : "Save grid area"}
              </button>
              {gridNote && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400">{gridNote}</p>
              )}
            </div>
          )}

          {mode === "feature" && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "point", label: "Point", icon: MapPin },
                    { id: "line", label: "Line", icon: RouteIcon },
                    { id: "polygon", label: "Polygon", icon: Shapes },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  const isActive = drawMode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        setDrawMode(m.id);
                        setPending([]);
                      }}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-all ${
                        isActive
                          ? "border-primary bg-primary text-primary-foreground shadow-xs"
                          : "border-border/60 bg-background hover:bg-muted text-foreground"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {drawMode === "none"
                  ? "Pick a tool, then click the map."
                  : `Mode: ${drawMode} · ${pending.length} vertex(es)`}
              </p>
              <button
                onClick={() => {
                  setDrawMode("line");
                  setCategory("Footpath");
                  setPending([]);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border/60 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors shadow-2xs"
              >
                <RouteIcon className="h-3.5 w-3.5 text-primary" />
                <span>Quick Footpath Mode</span>
              </button>
            </>
          )}

          {mode === "building" && (
            <p className="text-[11px] text-muted-foreground">
              {buildingLoc
                ? `Placed at ${buildingLoc[0].toFixed(5)}, ${buildingLoc[1].toFixed(5)}`
                : "Click the map to place the new building."}
            </p>
          )}

          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category"
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />

          {mode === "feature" && (
            <label className="flex items-center gap-3 text-xs text-muted-foreground">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                aria-label="New feature color"
                className="h-9 w-12 cursor-pointer rounded border border-border bg-background p-0.5"
              />
              Feature color <span className="font-mono uppercase">{color}</span>
            </label>
          )}

          <div className="flex gap-2">
            {mode === "feature" ? (
              <>
                <button
                  disabled={busy || pending.length === 0}
                  onClick={saveFeature}
                  className="flex-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-60"
                >
                  {busy ? "Saving…" : "Save feature"}
                </button>
                <button
                  onClick={() => setPending([])}
                  className="rounded-md border border-border px-3 py-1.5 text-xs"
                >
                  Reset
                </button>
              </>
            ) : (
              <>
                <button
                  disabled={busy || !buildingLoc}
                  onClick={saveBuilding}
                  className="flex-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-60"
                >
                  {busy ? "Saving…" : "Save building"}
                </button>
                <button
                  onClick={() => setBuildingLoc(null)}
                  className="rounded-md border border-border px-3 py-1.5 text-xs"
                >
                  Clear
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={undo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl/⌘ + Z)"
            className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs hover:bg-muted disabled:opacity-50"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo{undoStack.length ? ` (${undoStack.length})` : ""}
          </button>

          {/* lists */}
          <div className="space-y-2 pt-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Features ({features.length})
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {features.map((f) => (
                <div key={f.id} className="rounded-md border border-border bg-background px-2 py-1 text-xs">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setColorTarget(colorTarget === f.id ? null : f.id);
                        setExistingColor(validFeatureColor(f.color) ? f.color : DEFAULT_FEATURE_COLOR);
                      }}
                      title={`Change color for ${f.name}`}
                      aria-label={`Change color for ${f.name}`}
                      className="h-7 w-7 shrink-0 p-0"
                    >
                      <span className="h-4 w-4 rounded-full border border-border" style={{ backgroundColor: validFeatureColor(f.color) ? f.color : DEFAULT_FEATURE_COLOR }} />
                    </Button>
                    <span className="min-w-0 flex-1 truncate">
                      {f.name} <span className="text-muted-foreground">· {f.type.toLowerCase()}</span>
                    </span>
                    <Button variant="ghost" size="icon" onClick={() => delFeature(f.id)} title={`Delete ${f.name}`} aria-label={`Delete ${f.name}`} className="h-7 w-7 text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                  {colorTarget === f.id && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
                      <input type="color" value={existingColor} onChange={(e) => setExistingColor(e.target.value)} aria-label={`Pick color for ${f.name}`} className="h-8 w-10 cursor-pointer rounded border border-border bg-background p-0.5" />
                      <span className="font-mono uppercase text-muted-foreground">{existingColor}</span>
                      <Button size="sm" disabled={busy} onClick={() => saveFeatureColor(f.id, existingColor)}>Save</Button>
                      {f.color && <Button size="sm" variant="ghost" disabled={busy} onClick={() => saveFeatureColor(f.id, null)}>Default</Button>}
                    </div>
                  )}
                </div>
              ))}
              {features.length === 0 && (
                <p className="text-[11px] text-muted-foreground">No features yet.</p>
              )}
            </div>

            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Buildings ({buildings.length})
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {buildings.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-md border border-border bg-background px-2 py-1 text-xs"
                >
                  <span className="truncate">
                    {b.name} <span className="text-muted-foreground">· {b.category}</span>
                  </span>
                  <button
                    onClick={() => delBuilding(b.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {buildings.length === 0 && (
                <p className="text-[11px] text-muted-foreground">No buildings yet.</p>
              )}
            </div>
          </div>
        </aside>

        {/* Map */}
        <div className="relative h-[70vh] overflow-hidden rounded-lg border border-border">
          {mode === "grid" && gridSpec ? (
            <GridAreaPicker
              spec={gridSpec}
              theme={theme === "dark" ? "dark" : "light"}
              onChange={setGridSpec}
            />
          ) : (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading map…
              </div>
            }
          >
            <CampusMap
              key={campusId || "none"}
              showGrid={showGrid}
              basemap={basemap}
              grids={gridsForMap}
              buildings={[
                ...buildings.map((b) => ({
                  id: b.id,
                  name: b.name,
                  category: b.category,
                  lat: b.lat,
                  lng: b.lng,
                  gridId: "",
                })),
                ...previewBuildings,
              ]}
              center={campus ? [campus.centerLat, campus.centerLng] : undefined}
              theme={theme}
              selectedBuilding={null}
              userLocation={null}
              route={null}
              drawMode={mode === "feature" ? drawMode : "none"}
              drawnFeatures={drawnForMap}
              pendingDraw={pending}
              pendingColor={mode === "feature" ? color : undefined}
              onMapClick={onMapClick}
              onGridClick={() => {
                /* noop */
              }}
              onBuildingClick={() => {
                /* noop */
              }}
            />
          </Suspense>
          )}
          {buildingLoc && (
            <div className="pointer-events-none absolute left-3 top-3 rounded-md border border-primary/40 bg-primary/15 px-2 py-1 text-xs text-primary backdrop-blur">
              <MapPin className="mr-1 inline h-3 w-3" /> New building here
              <button
                onClick={() => setBuildingLoc(null)}
                className="pointer-events-auto ml-2 text-primary/80"
              >
                <X className="inline h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
