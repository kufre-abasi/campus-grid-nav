import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { assignGridCell, featureCentroid } from "@/lib/auto-geocode";
import { DEFAULT_UTM_ZONE, parseCoordinatePair, toLatLng } from "@/lib/coords";

export type ImportKind = "GRIDS" | "BUILDINGS" | "ROOMS" | "FEATURES";

export interface RowError {
  row: number;
  message: string;
}

/* ------------------------------------------------------------------ *
 * Field definitions — drive both the mapping UI and the row handlers.
 * ------------------------------------------------------------------ */

export interface FieldDef {
  key: string;
  label: string;
  required?: boolean;
  hint?: string;
}

export const FIELDS: Record<ImportKind, FieldDef[]> = {
  GRIDS: [
    { key: "geocode", label: "Cell code", required: true, hint: "e.g. UNIUYO-MC-A01" },
    { key: "row", label: "Row" },
    { key: "col", label: "Column" },
    { key: "lat", label: "Latitude / Northing" },
    { key: "lng", label: "Longitude / Easting" },
    { key: "label", label: "Cell name" },
    { key: "notes", label: "Notes" },
  ],
  BUILDINGS: [
    { key: "name", label: "Building name", required: true },
    { key: "code", label: "Building ID", hint: "e.g. ADMIN1, ENG_1 — links offices to it" },
    { key: "category", label: "Category" },
    { key: "faculty", label: "Faculty" },
    { key: "description", label: "Description" },
    { key: "coordinate", label: "Coordinate (one cell)", hint: '"386325.00,557415.00"' },
    { key: "lat", label: "Latitude / Northing (N)" },
    { key: "lng", label: "Longitude / Easting (E)" },
  ],
  ROOMS: [
    { key: "name", label: "Office / room name", required: true },
    { key: "buildingCode", label: "Building ID", hint: "matches the building's ID" },
    { key: "buildingName", label: "Building name", hint: "used when no ID is given" },
    { key: "floor", label: "Floor" },
    { key: "code", label: "Room code" },
    { key: "category", label: "Category", hint: "office, lecture hall, library…" },
    { key: "faculty", label: "Faculty" },
    { key: "department", label: "Department" },
    { key: "capacity", label: "Capacity / desks" },
    { key: "coordinate", label: "Coordinate (one cell)" },
    { key: "lat", label: "Latitude / Northing (N)" },
    { key: "lng", label: "Longitude / Easting (E)" },
  ],
  FEATURES: [
    { key: "name", label: "Feature name", required: true },
    { key: "type", label: "Type", hint: "POINT, LINE or POLYGON" },
    { key: "category", label: "Category", hint: "streetlight, road, footpath…" },
    { key: "geometryWKT", label: "Geometry (WKT)" },
    { key: "coordinate", label: "Coordinate (one cell)" },
    { key: "lat", label: "Latitude / Northing (N)" },
    { key: "lng", label: "Longitude / Easting (E)" },
  ],
};

/** Header aliases used to pre-fill the mapping from real survey sheets. */
const ALIASES: Record<string, string[]> = {
  // Ordered by preference — the earliest alias that appears in the sheet wins.
  name: [
    "room name",
    "name_of_office",
    "name of office",
    "office name",
    "office",
    "name",
    "bld name",
    "building name",
    "rd__name",
    "feature name",
  ],
  code: ["code", "room code", "off_id", "bld_id", "bld_ id", "building id", "strl_id", "ep_id", "rd__id"],
  buildingCode: ["bld_id", "bld_ id", "building id", "building code"],
  buildingName: ["bld name", "building name"],
  floor: ["floor"],
  category: ["category", "type", "feature type"],
  faculty: ["faculty", "fac_id"],
  department: ["department", "dept_id"],
  capacity: ["capacity", "desk", "desks", "no_of_rooms", "no_of_rooms occupied"],
  coordinate: ["coordinate", "coordinate(x,y)", "coordinates"],
  lat: ["lat", "latitude", "northing", "northing (n)", "northings", "n"],
  lng: ["lng", "lon", "long", "longitude", "easting", "easting (e)", "eastings", "e"],
  geometryWKT: ["geometrywkt", "wkt", "geometry"],
  geocode: ["geocode", "cell", "cell code", "sq"],
  row: ["row"],
  col: ["col", "column"],
  label: ["label", "cell name"],
  notes: ["notes", "note", "remark"],
  type: ["type", "feature type"],
  description: ["description", "remark", "notes"],
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Best-guess mapping of target fields to the sheet's headers. */
export function suggestMapping(kind: ImportKind, headers: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  for (const f of FIELDS[kind]) {
    const alias = ALIASES[f.key] ?? [f.key];
    // Pick the header matching the highest-priority alias, not the first column.
    const hit = headers
      .filter((h) => h && !taken.has(h) && alias.includes(norm(h)))
      .sort((a, b) => alias.indexOf(norm(a)) - alias.indexOf(norm(b)))[0];
    if (hit) {
      out[f.key] = hit;
      taken.add(hit);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Workbook reading
 * ------------------------------------------------------------------ */

export interface SheetData {
  name: string;
  /** Raw grid of the sheet, so any row can be chosen as the header row. */
  matrix: unknown[][];
}

export async function readWorkbook(file: File): Promise<SheetData[]> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map((name) => ({
    name,
    matrix: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
      header: 1,
      defval: "",
      blankrows: false,
    }),
  }));
}

/** Row index (0-based) that most likely holds the column titles. */
export function guessHeaderRow(matrix: unknown[][]): number {
  let best = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(matrix.length, 10); i++) {
    const cells = (matrix[i] ?? []).filter((c) => String(c ?? "").trim() !== "");
    const texty = cells.filter((c) => typeof c === "string").length;
    const score = cells.length + texty;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export function headersOf(matrix: unknown[][], headerRow: number): string[] {
  return (matrix[headerRow] ?? []).map((c) => String(c ?? "").trim());
}

export function rowsOf(matrix: unknown[][], headerRow: number): Record<string, unknown>[] {
  const headers = headersOf(matrix, headerRow);
  const out: Record<string, unknown>[] = [];
  for (let i = headerRow + 1; i < matrix.length; i++) {
    const r = matrix[i] ?? [];
    const obj: Record<string, unknown> = {};
    let any = false;
    headers.forEach((h, c) => {
      if (!h) return;
      const v = r[c];
      obj[h] = v;
      if (String(v ?? "").trim() !== "") any = true;
    });
    if (any) out.push(obj);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Templates
 * ------------------------------------------------------------------ */

const SAMPLE: Record<ImportKind, (string | number)[]> = {
  GRIDS: ["UNIUYO-MC-A01", 0, 0, 5.0407, 7.9768, "North gate block", ""],
  BUILDINGS: ["Central Administrative Block", "ADMIN1", "administration", "", "", "386593.35,557008.59", "", ""],
  ROOMS: [
    "Directorate of Academic Planning",
    "ADMIN1",
    "Central Administrative Block",
    "GROUND FLOOR",
    "",
    "office",
    "",
    "",
    5,
    "",
    "",
    "",
  ],
  FEATURES: ["Ring Road", "LINE", "road", "LINESTRING(7.9745 5.0421, 7.9748 5.0409)", "", "", ""],
};

export function downloadTemplate(kind: ImportKind) {
  const headers = FIELDS[kind].map((f) => f.label);
  const keys = FIELDS[kind].map((f) => f.key);
  const ws = XLSX.utils.aoa_to_sheet([keys, headers, SAMPLE[kind]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, kind.toLowerCase());
  XLSX.writeFile(wb, `${kind.toLowerCase()}-template.xlsx`);
}

/* ------------------------------------------------------------------ *
 * Import execution
 * ------------------------------------------------------------------ */

function num(v: unknown) {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
}
const str = (v: unknown) => String(v ?? "").trim();

function wktToGeoJson(wkt: string) {
  const m = /^\s*(POINT|LINESTRING|POLYGON)\s*\((.*)\)\s*$/i.exec(wkt);
  if (!m) throw new Error("Invalid WKT geometry");
  const type = m[1].toUpperCase();
  const body = m[2];
  const pair = (s: string) => {
    const [x, y] = s.trim().split(/\s+/).map(Number);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Invalid coordinate in WKT");
    return [x, y];
  };
  if (type === "POINT") return { type: "Point", coordinates: pair(body) };
  if (type === "LINESTRING") return { type: "LineString", coordinates: body.split(",").map(pair) };
  const ring = body.replace(/^\(|\)$/g, "");
  return { type: "Polygon", coordinates: [ring.split(",").map(pair)] };
}

export interface MappedImportArgs {
  kind: ImportKind;
  orgId: string;
  campusId: string;
  file: File;
  sheetName?: string;
  headerRow?: number;
  /** target field key → sheet header */
  mapping: Record<string, string>;
  utmZone?: number;
}

/**
 * Applies a mapped workbook to Lovable Cloud one row at a time, so a single bad
 * row never aborts the file. Coordinates may arrive as degrees, as UTM metres
 * in separate E/N columns, or as one combined "x,y" cell — all are normalised
 * to WGS84 and auto-assigned to a grid cell.
 */
export async function runMappedImport({
  kind,
  orgId,
  campusId,
  file,
  sheetName,
  headerRow,
  mapping,
  utmZone = DEFAULT_UTM_ZONE,
}: MappedImportArgs) {
  const { data: userRes } = await supabase.auth.getUser();
  const userId = userRes.user?.id ?? null;

  const { data: job, error: jobErr } = (await supabase
    .from("import_jobs")
    .insert({
      orgId,
      campusId,
      kind,
      status: "RUNNING",
      filename: file.name,
      userId,
    } as never)
    .select("id")
    .single()) as { data: { id: string }; error: { message: string } | null };
  if (jobErr) throw new Error(jobErr.message);

  const errors: RowError[] = [];
  let created = 0;
  let updated = 0;
  let total = 0;

  const pick = (r: Record<string, unknown>, key: string) =>
    mapping[key] ? r[mapping[key]] : undefined;

  /** Coordinate for a row from any of the mapped coordinate columns. */
  const coordOf = (r: Record<string, unknown>) => {
    const combined = pick(r, "coordinate");
    if (str(combined)) {
      const p = parseCoordinatePair(combined, utmZone);
      if (p) return p;
    }
    return toLatLng(num(pick(r, "lat")), num(pick(r, "lng")), utmZone);
  };

  /**
   * Some survey sheets write the easting and the northing of the *building*
   * on two separate rows ("386674.848mE" then "557721.365mN"). Collect those
   * so every row of that sheet can fall back to the pair.
   */
  const sheetFallbackCoord = (rows: Record<string, unknown>[]) => {
    let e: number | undefined;
    let n: number | undefined;
    for (const r of rows) {
      for (const key of ["coordinate", "lat", "lng"]) {
        const v = str(pick(r, key));
        const m = v.match(/^([\d.]+)\s*m?\s*([EN])$/i);
        if (!m) continue;
        const val = Number(m[1]);
        if (!Number.isFinite(val)) continue;
        if (m[2].toUpperCase() === "E") e ??= val;
        else n ??= val;
      }
      if (e != null && n != null) break;
    }
    if (e == null || n == null) return null;
    return toLatLng(n, e, utmZone);
  };

  try {
    const sheets = await readWorkbook(file);
    const sheet = sheets.find((s) => s.name === sheetName) ?? sheets[0];
    if (!sheet) throw new Error("Workbook has no sheets");
    const hr = headerRow ?? guessHeaderRow(sheet.matrix);
    const rows = rowsOf(sheet.matrix, hr);
    total = rows.length;
    const fallbackCoord = sheetFallbackCoord(rows);


    // Buildings touched in this run, so office rows can attach to them and
    // inherit their coordinate when the office row has none.
    const buildingCache = new Map<string, { id: string; lat: number; lng: number } | null>();

    async function findBuilding(code: string, name: string) {
      const key = `${code}|${name}`.toLowerCase();
      if (buildingCache.has(key)) return buildingCache.get(key)!;
      let found: { id: string; lat: number; lng: number } | null = null;
      if (code) {
        const { data } = await supabase
          .from("buildings")
          .select("id, lat, lng")
          .eq("campusId", campusId)
          .eq("code", code)
          .maybeSingle();
        found = (data as typeof found) ?? null;
      }
      if (!found && name) {
        const { data } = await supabase
          .from("buildings")
          .select("id, lat, lng")
          .eq("campusId", campusId)
          .ilike("name", name)
          .maybeSingle();
        found = (data as typeof found) ?? null;
      }
      buildingCache.set(key, found);
      return found;
    }

    // Grid sheets can hold thousands of cells: validate locally, then write in
    // batches instead of two round-trips per row.
    if (kind === "GRIDS") {
      const existing = new Map<string, { id: string; version: number | null }>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("grids")
          .select("id, version, geocode")
          .eq("campusId", campusId)
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        for (const g of data ?? []) existing.set(g.geocode, g);
        if (!data || data.length < 1000) break;
      }
      const seen = new Set<string>();
      const inserts: Record<string, unknown>[] = [];
      const updates: Record<string, unknown>[] = [];
      rows.forEach((r, i) => {
        const line = hr + 2 + i;
        const geocode = str(pick(r, "geocode"));
        if (!geocode) return errors.push({ row: line, message: "Cell code is required" });
        if (seen.has(geocode))
          return errors.push({ row: line, message: `Duplicate cell code ${geocode} in file` });
        const c = coordOf(r);
        if (!c) return errors.push({ row: line, message: "A valid coordinate is required" });
        seen.add(geocode);
        const payload: Record<string, unknown> = {
          orgId,
          campusId,
          geocode,
          row: num(pick(r, "row")) ?? 0,
          col: num(pick(r, "col")) ?? 0,
          centerLat: c.lat,
          centerLng: c.lng,
          label: str(pick(r, "label")) || null,
          notes: str(pick(r, "notes")) || null,
        };
        const ex = existing.get(geocode);
        if (ex)
          updates.push({
            ...payload,
            id: ex.id,
            version: (ex.version ?? 1) + 1,
            updatedAt: new Date().toISOString(),
          });
        else inserts.push(payload);
      });
      const BATCH = 500;
      for (let i = 0; i < inserts.length; i += BATCH) {
        const { error } = await supabase.from("grids").insert(inserts.slice(i, i + BATCH) as never);
        if (error) errors.push({ row: 0, message: `Cells ${i + 1}–${i + BATCH}: ${error.message}` });
        else created += Math.min(BATCH, inserts.length - i);
      }
      for (let i = 0; i < updates.length; i += BATCH) {
        const { error } = await supabase
          .from("grids")
          .upsert(updates.slice(i, i + BATCH) as never, { onConflict: "id" });
        if (error) errors.push({ row: 0, message: `Updates ${i + 1}–${i + BATCH}: ${error.message}` });
        else updated += Math.min(BATCH, updates.length - i);
      }
    }

    for (let i = 0; kind !== "GRIDS" && i < rows.length; i++) {
      const r = rows[i];
      const line = hr + 2 + i;
      try {
        if ((kind as ImportKind) === "GRIDS") {
          const geocode = str(pick(r, "geocode"));
          if (!geocode) throw new Error("Cell code is required");
          const c = coordOf(r);
          if (!c) throw new Error("A valid coordinate is required");
          const { data: existing } = await supabase
            .from("grids")
            .select("id, version")
            .eq("campusId", campusId)
            .eq("geocode", geocode)
            .maybeSingle();
          const payload = {
            orgId,
            campusId,
            geocode,
            row: num(pick(r, "row")) ?? 0,
            col: num(pick(r, "col")) ?? 0,
            centerLat: c.lat,
            centerLng: c.lng,
            label: str(pick(r, "label")) || undefined,
            notes: str(pick(r, "notes")) || undefined,
          };
          if (existing) {
            const { error } = await supabase
              .from("grids")
              .update({
                ...payload,
                version: (existing.version ?? 1) + 1,
                updatedAt: new Date().toISOString(),
              })
              .eq("id", existing.id);
            if (error) throw new Error(error.message);
            updated++;
          } else {
            const { error } = await supabase.from("grids").insert(payload);
            if (error) throw new Error(error.message);
            created++;
          }
        } else if (kind === "BUILDINGS") {
          const code = str(pick(r, "code")) || null;
          // A coordinates-only sheet lists buildings by their ID — use it as the name.
          const name = str(pick(r, "name")) || code || "";
          if (!name) throw new Error("Building name or ID is required");
          const c = coordOf(r) ?? fallbackCoord;
          if (!c) throw new Error("A valid coordinate is required");
          const auto = await assignGridCell(campusId, c.lat, c.lng);
          const payload = {
            orgId,
            campusId,
            name,
            code,
            category: str(pick(r, "category")) || "general",
            faculty: str(pick(r, "faculty")) || null,
            description: str(pick(r, "description")) || null,
            lat: c.lat,
            lng: c.lng,
            geocode: auto.geocode,
            campusGeocode: auto.geocode,
            updatedAt: new Date().toISOString(),
          };
          const existing = await findBuilding(code ?? "", name);
          if (existing) {
            const { error } = await supabase
              .from("buildings")
              .update(payload as never)
              .eq("id", existing.id);
            if (error) throw new Error(error.message);
            updated++;
          } else {
            const { data, error } = await supabase
              .from("buildings")
              .insert(payload as never)
              .select("id")
              .single();
            if (error) throw new Error(error.message);
            buildingCache.set(`${code ?? ""}|${name}`.toLowerCase(), {
              id: (data as { id: string }).id,
              lat: c.lat,
              lng: c.lng,
            });
            created++;
          }
        } else if (kind === "ROOMS") {
          const name = str(pick(r, "name"));
          if (!name) throw new Error("Office name is required");
          const bCode = str(pick(r, "buildingCode"));
          const bName = str(pick(r, "buildingName"));
          let building = await findBuilding(bCode, bName);
          let c = coordOf(r) ?? fallbackCoord;


          // Auto-create the parent building the first time we meet its ID.
          if (!building && (bCode || bName) && c) {
            const auto = await assignGridCell(campusId, c.lat, c.lng);
            const { data, error } = await supabase
              .from("buildings")
              .insert({
                orgId,
                campusId,
                name: bName || bCode,
                code: bCode || null,
                category: "general",
                lat: c.lat,
                lng: c.lng,
                geocode: auto.geocode,
                campusGeocode: auto.geocode,
              } as never)
              .select("id")
              .single();
            if (error) throw new Error(error.message);
            building = { id: (data as { id: string }).id, lat: c.lat, lng: c.lng };
            buildingCache.set(`${bCode}|${bName}`.toLowerCase(), building);
            created++;
          }
          if (!c && building) c = { lat: building.lat, lng: building.lng };
          // Offices with no coordinate yet are still saved and searchable; the
          // building ID is remembered so they attach once the building's
          // coordinate arrives (see relinkRooms).
          const auto = c ? await assignGridCell(campusId, c.lat, c.lng) : null;
          const payload = {
            orgId,
            campusId,
            buildingId: building?.id ?? null,
            attributes: bCode || bName ? { buildingCode: bCode || bName } : null,
            name,
            code: str(pick(r, "code")) || null,
            floor: str(pick(r, "floor")) || null,
            category: str(pick(r, "category")) || "office",
            faculty: str(pick(r, "faculty")) || null,
            department: str(pick(r, "department")) || null,
            capacity: num(pick(r, "capacity")),
            lat: c?.lat ?? null,
            lng: c?.lng ?? null,
            geocode: auto?.geocode ?? null,
            updatedAt: new Date().toISOString(),
          };
          const { data: existing } = await supabase
            .from("rooms")
            .select("id")
            .eq("campusId", campusId)
            .eq("name", name)
            .eq("buildingId", building?.id ?? "")
            .maybeSingle();
          if (existing) {
            const { error } = await supabase
              .from("rooms")
              .update(payload as never)
              .eq("id", (existing as { id: string }).id);
            if (error) throw new Error(error.message);
            updated++;
          } else {
            const { error } = await supabase.from("rooms").insert(payload as never);
            if (error) throw new Error(error.message);
            created++;
          }
        } else {
          const name = str(pick(r, "name"));
          if (!name) throw new Error("Feature name is required");
          const wkt = str(pick(r, "geometryWKT"));
          let geojson: unknown;
          let type = str(pick(r, "type")).toUpperCase();
          if (wkt) {
            geojson = wktToGeoJson(wkt);
            type = type || ((geojson as { type: string }).type === "Point" ? "POINT" : "LINE");
          } else {
            const c = coordOf(r);
            if (!c) throw new Error("Provide WKT geometry or a coordinate");
            geojson = { type: "Point", coordinates: [c.lng, c.lat] };
            type = "POINT";
          }
          if (!["POINT", "LINE", "POLYGON"].includes(type)) type = "POINT";
          const centroid = featureCentroid(geojson);
          const auto = centroid ? await assignGridCell(campusId, centroid.lat, centroid.lng) : null;
          const payload = {
            orgId,
            campusId,
            name,
            type,
            category: str(pick(r, "category")) || "general",
            geojson: geojson as never,
            geocode: auto?.geocode ?? null,
            updatedAt: new Date().toISOString(),
          };
          const { data: existing } = await supabase
            .from("features")
            .select("id")
            .eq("campusId", campusId)
            .eq("name", name)
            .maybeSingle();
          if (existing) {
            const { error } = await supabase
              .from("features")
              .update(payload as never)
              .eq("id", (existing as { id: string }).id);
            if (error) throw new Error(error.message);
            updated++;
          } else {
            const { error } = await supabase.from("features").insert(payload as never);
            if (error) throw new Error(error.message);
            created++;
          }
        }
      } catch (e) {
        errors.push({ row: line, message: (e as Error).message });
      }
    }

    await supabase
      .from("import_jobs")
      .update({
        status: errors.length && created + updated === 0 ? "FAILED" : "COMPLETED",
        totalRows: total,
        createdCount: created,
        updatedCount: updated,
        errorCount: errors.length,
        errors: errors as never,
      })
      .eq("id", job.id);

    await supabase.from("audit_logs").insert({
      orgId,
      userId,
      action: "import.run",
      entity: kind,
      entityId: job.id,
      diff: { created, updated, errors: errors.length, file: file.name } as never,
    });

    return { jobId: job.id, total, created, updated, errors };
  } catch (e) {
    await supabase
      .from("import_jobs")
      .update({
        status: "FAILED",
        errorCount: 1,
        errors: [{ row: 0, message: (e as Error).message }] as never,
      })
      .eq("id", job.id);
    throw e;
  }
}
