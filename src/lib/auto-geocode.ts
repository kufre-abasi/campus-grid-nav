/**
 * Automatic grid-cell assignment.
 *
 * Admins only feed coordinates (typed in, drawn on the map, or uploaded in a
 * spreadsheet). Every write of a building or feature runs through here, which:
 *   1. loads the campus grid spec (centre + rows/cols/cell size),
 *   2. works out which grid cell the coordinate falls into,
 *   3. makes sure that cell exists as a row in `grids` (created on demand),
 *   4. returns the geocode so it can be stamped on the record.
 */

import { supabase } from "@/integrations/supabase/client";
import {
  buildGridCells,
  cellDegrees,
  deriveAreaCode,
  geocodeAt,
  gridBounds,
  type GridSpec,
} from "./grid-builder";

export interface CampusSpec extends GridSpec {
  id: string;
  orgId: string;
  name: string;
}

const cache = new Map<string, { spec: CampusSpec; at: number }>();
const TTL = 60_000;

/** Forget cached specs (call after the grid is resized/extended). */
export function clearSpecCache(campusId?: string) {
  if (campusId) cache.delete(campusId);
  else cache.clear();
}

export async function getCampusSpec(campusId: string): Promise<CampusSpec | null> {
  const hit = cache.get(campusId);
  if (hit && Date.now() - hit.at < TTL) return hit.spec;
  const { data } = await supabase
    .from("campuses")
    .select(
      'id, "orgId", name, code, "centerLat", "centerLng", "gridRows", "gridCols", "gridSizeM"',
    )
    .eq("id", campusId)
    .maybeSingle();
  if (!data) return null;
  const spec: CampusSpec = {
    id: data.id,
    orgId: data.orgId,
    name: data.name,
    centerLat: data.centerLat,
    centerLng: data.centerLng,
    rows: data.gridRows ?? 10,
    cols: data.gridCols ?? 10,
    sizeM: data.gridSizeM ?? 50,
    code: (data as { code?: string | null }).code || deriveAreaCode(data.name),
  };
  cache.set(campusId, { spec, at: Date.now() });
  return spec;
}

/** Best-effort centroid of any GeoJSON geometry (or Feature wrapper). */
export function featureCentroid(geojson: unknown): { lat: number; lng: number } | null {
  const g = geojson as any;
  const geom = g?.geometry ?? g;
  if (!geom?.type) return null;
  const pts: number[][] = [];
  const walk = (c: any) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number" && typeof c[1] === "number") pts.push(c as number[]);
    else c.forEach(walk);
  };
  walk(geom.coordinates);
  if (!pts.length) return null;
  const lng = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return { lat, lng };
}

export interface Assignment {
  geocode: string | null;
  /** True when the grid row for this cell had to be created. */
  createdCell: boolean;
  /** True when the coordinate sits outside the campus grid. */
  offGrid: boolean;
}

/**
 * Resolve the grid cell for a coordinate and make sure it exists in `grids`.
 * Off-grid coordinates are allowed — they simply get no geocode.
 */
export async function assignGridCell(
  campusId: string,
  lat: number,
  lng: number,
  opts: { createMissing?: boolean } = {},
): Promise<Assignment> {
  const spec = await getCampusSpec(campusId);
  if (!spec || !Number.isFinite(lat) || !Number.isFinite(lng))
    return { geocode: null, createdCell: false, offGrid: true };

  const geocode = geocodeAt(spec, lat, lng);
  if (!geocode) return { geocode: null, createdCell: false, offGrid: true };
  if (opts.createMissing === false) return { geocode, createdCell: false, offGrid: false };

  const { data: existing } = await supabase
    .from("grids")
    .select("id")
    .eq("campusId", campusId)
    .eq("geocode", geocode)
    .maybeSingle();
  if (existing) return { geocode, createdCell: false, offGrid: false };

  const { dLat, dLng } = cellDegrees(spec);
  const [[south, west]] = gridBounds(spec);
  const row = Math.floor((lat - south) / dLat);
  const col = Math.floor((lng - west) / dLng);
  const { error } = await supabase.from("grids").insert({
    orgId: spec.orgId,
    campusId,
    geocode,
    row,
    col,
    centerLat: south + row * dLat + dLat / 2,
    centerLng: west + col * dLng + dLng / 2,
  } as never);
  // A parallel write may have created it first — that's fine.
  return { geocode, createdCell: !error, offGrid: false };
}

/** Assign a cell for a building payload (returns fields to merge into the row). */
export async function geocodeBuildingPatch(
  campusId: string | undefined,
  lat: unknown,
  lng: unknown,
): Promise<{ geocode: string | null; campusGeocode: string | null } | null> {
  if (!campusId || typeof lat !== "number" || typeof lng !== "number") return null;
  const { geocode } = await assignGridCell(campusId, lat, lng);
  return { geocode, campusGeocode: geocode };
}

/** Assign a cell for a feature payload from its geometry. */
export async function geocodeFeaturePatch(
  campusId: string | undefined,
  geojson: unknown,
): Promise<{ geocode: string | null } | null> {
  if (!campusId || !geojson) return null;
  const c = featureCentroid(geojson);
  if (!c) return null;
  const { geocode } = await assignGridCell(campusId, c.lat, c.lng);
  return { geocode };
}

/**
 * Attach offices that arrived before their building did. Uploads often list
 * offices by building ID only, with the coordinates in a separate sheet — this
 * links them up and gives them the building's position and grid cell.
 */
export async function relinkRooms(campusId: string) {
  const [{ data: rooms }, { data: buildings }] = await Promise.all([
    supabase
      .from("rooms")
      .select('id, "buildingId", attributes, lat, lng')
      .eq("campusId", campusId),
    supabase.from("buildings").select("id, name, code, lat, lng").eq("campusId", campusId),
  ]);
  if (!rooms?.length || !buildings?.length) return 0;

  const byKey = new Map<string, (typeof buildings)[number]>();
  for (const b of buildings) {
    if (b.code) byKey.set(b.code.toLowerCase(), b);
    byKey.set(b.name.toLowerCase(), b);
  }

  let linked = 0;
  for (const r of rooms) {
    const key = String((r.attributes as { buildingCode?: string } | null)?.buildingCode ?? "")
      .trim()
      .toLowerCase();
    const host = r.buildingId
      ? buildings.find((b) => b.id === r.buildingId)
      : key
        ? byKey.get(key)
        : undefined;
    if (!host) continue;
    if (r.buildingId === host.id && r.lat != null && r.lng != null) continue;
    const { geocode } = await assignGridCell(campusId, host.lat, host.lng);
    await supabase
      .from("rooms")
      .update({ buildingId: host.id, lat: host.lat, lng: host.lng, geocode } as never)
      .eq("id", r.id);
    linked++;
  }
  return linked;
}

/**
 * Name every grid cell after what it contains, so the grid reads as a
 * directory of the campus rather than bare codes.
 */
export async function populateCellLabels(campusId: string) {
  const [b, f, r] = await Promise.all([
    supabase.from("buildings").select("name, geocode").eq("campusId", campusId),
    supabase.from("features").select("name, geocode").eq("campusId", campusId),
    supabase.from("rooms").select("name, geocode").eq("campusId", campusId),
  ]);

  const names = new Map<string, string[]>();
  const add = (code: string | null, name: string) => {
    if (!code || !name) return;
    const list = names.get(code) ?? [];
    if (!list.includes(name)) list.push(name);
    names.set(code, list);
  };
  (b.data ?? []).forEach((x) => add(x.geocode, x.name));
  (f.data ?? []).forEach((x) => add(x.geocode, x.name));
  (r.data ?? []).forEach((x) => add((x as { geocode: string | null }).geocode, x.name));

  // Only the cells that hold something are read (grids can have 100k+ cells).
  const cellsWithData = await cellsByCode(campusId, [...names.keys()], "id, geocode, label");
  let labelled = 0;
  for (const cell of cellsWithData as { id: string; geocode: string; label: string | null }[]) {
    const list = names.get(cell.geocode);
    if (!list?.length) continue;
    const label = list.slice(0, 3).join(", ") + (list.length > 3 ? ` +${list.length - 3} more` : "");
    if (cell.label === label) continue;
    await supabase.from("grids").update({ label } as never).eq("id", cell.id);
    labelled++;
  }
  return labelled;
}

/** Read only the named cells of a campus, in chunks small enough for a URL. */
async function cellsByCode(campusId: string, codes: string[], fields: string) {
  const out: unknown[] = [];
  for (let i = 0; i < codes.length; i += 150) {
    const { data } = await supabase
      .from("grids")
      .select(fields)
      .eq("campusId", campusId)
      .in("geocode", codes.slice(i, i + 150));
    out.push(...((data as unknown[]) ?? []));
  }
  return out;
}

/**
 * Backfill every building, office and feature of a campus and materialise any
 * grid cells that hold data. Used by the "Auto-assign grid cells" admin action.
 */
export async function backfillCampus(campusId: string) {
  const spec = await getCampusSpec(campusId);
  if (!spec) throw new Error("Campus not found");

  const [b, f, rm] = await Promise.all([
    supabase.from("buildings").select("id, lat, lng").eq("campusId", campusId),
    supabase.from("features").select("id, geojson").eq("campusId", campusId),
    supabase.from("rooms").select('id, lat, lng, "buildingId"').eq("campusId", campusId),
  ]);

  const all = buildGridCells(spec);
  const byCode = new Map(all.map((c) => [c.geocode, c]));
  const needed = new Set<string>();
  let assigned = 0;
  let offGrid = 0;

  for (const row of b.data ?? []) {
    const code = geocodeAt(spec, row.lat, row.lng);
    if (code) {
      needed.add(code);
      assigned++;
    } else offGrid++;
    await supabase
      .from("buildings")
      .update({ geocode: code, campusGeocode: code } as never)
      .eq("id", row.id);
  }
  for (const row of f.data ?? []) {
    const c = featureCentroid(row.geojson);
    const code = c ? geocodeAt(spec, c.lat, c.lng) : null;
    if (code) {
      needed.add(code);
      assigned++;
    } else offGrid++;
    await supabase
      .from("features")
      .update({ geocode: code } as never)
      .eq("id", row.id);
  }

  // Offices inherit their building's coordinate when they were captured
  // without one of their own.
  const bById = new Map((b.data ?? []).map((x) => [x.id, x]));
  for (const row of (rm.data ?? []) as {
    id: string;
    lat: number | null;
    lng: number | null;
    buildingId: string | null;
  }[]) {
    const host = row.buildingId ? bById.get(row.buildingId) : null;
    const lat = row.lat ?? host?.lat ?? null;
    const lng = row.lng ?? host?.lng ?? null;
    const code = lat != null && lng != null ? geocodeAt(spec, lat, lng) : null;
    if (code) {
      needed.add(code);
      assigned++;
    } else offGrid++;
    await supabase
      .from("rooms")
      .update({ geocode: code, lat, lng } as never)
      .eq("id", row.id);
  }

  const have = new Set(
    ((await cellsByCode(campusId, [...needed], "geocode")) as { geocode: string }[]).map(
      (r) => r.geocode,
    ),
  );
  const missing = [...needed].filter((c) => !have.has(c)).map((c) => byCode.get(c)!);
  if (missing.length) {
    await supabase.from("grids").insert(
      missing.map((c) => ({
        orgId: spec.orgId,
        campusId,
        geocode: c.geocode,
        row: c.row,
        col: c.col,
        centerLat: c.centerLat,
        centerLng: c.centerLng,
      })) as never,
    );
  }

  return { assigned, offGrid, cellsCreated: missing.length };
}
