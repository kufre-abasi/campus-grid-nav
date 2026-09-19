import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { assignGridCell, featureCentroid } from "@/lib/auto-geocode";

export type ImportKind = "GRIDS" | "BUILDINGS" | "FEATURES";

export interface RowError {
  row: number;
  message: string;
}

const HEADERS: Record<ImportKind, string[]> = {
  GRIDS: ["geocode", "row", "col", "centerLat", "centerLng", "label", "notes"],
  BUILDINGS: ["name", "category", "lat", "lng", "description"],
  FEATURES: ["type", "name", "category", "geometryWKT"],
};

const SAMPLE: Record<ImportKind, (string | number)[]> = {
  GRIDS: ["SQ1", 0, 0, 5.1471, 7.9028, "North gate block", ""],
  BUILDINGS: ["Main Library", "academic", 5.1473, 7.903, "Central library"],
  FEATURES: ["POINT", "Main Gate", "entrance", "POINT(7.9028 5.1471)"],
};

/** Builds a downloadable .xlsx template for the given import kind. */
export function downloadTemplate(kind: ImportKind) {
  const ws = XLSX.utils.aoa_to_sheet([HEADERS[kind], SAMPLE[kind]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, kind.toLowerCase());
  XLSX.writeFile(wb, `${kind.toLowerCase()}-template.xlsx`);
}

function num(v: unknown) {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : null;
}

/** Minimal WKT → GeoJSON for POINT / LINESTRING / POLYGON. */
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

interface RunArgs {
  kind: ImportKind;
  orgId: string;
  campusId: string;
  file: File;
}

/**
 * Parses an uploaded workbook in the browser, validates each row, applies it to
 * Lovable Cloud and records an import job + audit entry. Rows are applied
 * individually so a single bad row never aborts the whole file.
 */
export async function runImport({ kind, orgId, campusId, file }: RunArgs) {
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
      createdBy: userId,
    } as never)
    .select("id")
    .single()) as { data: { id: string }; error: { message: string } | null };
  if (jobErr) throw new Error(jobErr.message);

  const errors: RowError[] = [];
  let created = 0;
  let updated = 0;
  let total = 0;

  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    total = rows.length;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const line = i + 2; // header is line 1
      try {
        if (kind === "GRIDS") {
          const geocode = String(r.geocode ?? "").trim();
          const row = num(r.row);
          const col = num(r.col);
          const centerLat = num(r.centerLat);
          const centerLng = num(r.centerLng);
          if (!geocode) throw new Error("geocode is required");
          if (row === null || col === null) throw new Error("row and col must be numbers");
          if (centerLat === null || centerLng === null)
            throw new Error("centerLat and centerLng must be numbers");
          if (centerLat < -90 || centerLat > 90) throw new Error("centerLat out of range");
          if (centerLng < -180 || centerLng > 180) throw new Error("centerLng out of range");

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
            row,
            col,
            centerLat,
            centerLng,
            label: String(r.label ?? "") || undefined,
            notes: String(r.notes ?? "") || undefined,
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
          const name = String(r.name ?? "").trim();
          const lat = num(r.lat);
          const lng = num(r.lng);
          if (!name) throw new Error("name is required");
          if (lat === null || lat < -90 || lat > 90) throw new Error("lat is invalid");
          if (lng === null || lng < -180 || lng > 180) throw new Error("lng is invalid");

          // Grid cell is assigned automatically from the coordinate.
          const auto = await assignGridCell(campusId, lat, lng);

          const payload = {
            orgId,
            campusId,
            name,
            category: String(r.category ?? "") || undefined,
            lat,
            lng,
            description: String(r.description ?? "") || undefined,
            geocode: auto.geocode,
            campusGeocode: auto.geocode,
          };

          const { data: existing } = await supabase
            .from("buildings")
            .select("id")
            .eq("campusId", campusId)
            .eq("name", name)
            .maybeSingle();

          if (existing) {
            const { error } = await supabase
              .from("buildings")
              .update({ ...payload, updatedAt: new Date().toISOString() })
              .eq("id", existing.id);
            if (error) throw new Error(error.message);
            updated++;
          } else {
            const { error } = await supabase.from("buildings").insert(payload);
            if (error) throw new Error(error.message);
            created++;
          }
        } else {
          const type = String(r.type ?? "")
            .trim()
            .toUpperCase();
          if (!["POINT", "LINE", "LINESTRING", "POLYGON"].includes(type))
            throw new Error("type must be POINT, LINE or POLYGON");
          const geojson = wktToGeoJson(String(r.geometryWKT ?? ""));
          const c = featureCentroid(geojson);
          const auto = c
            ? await assignGridCell(campusId, c.lat, c.lng)
            : { geocode: null as string | null };
          const { error } = await supabase.from("features").insert({
            orgId,
            campusId,
            type: type === "LINESTRING" ? "LINE" : type,
            name: String(r.name ?? "") || "Untitled",
            category: String(r.category ?? "") || undefined,
            geojson: geojson as never,
            geocode: auto.geocode,
            createdBy: userId,
          });
          if (error) throw new Error(error.message);
          created++;
        }
      } catch (e) {
        errors.push({ row: line, message: e instanceof Error ? e.message : String(e) });
      }
    }

    await supabase
      .from("import_jobs")
      .update({
        status: errors.length === total && total > 0 ? "FAILED" : "COMPLETED",
        totalRows: total,
        createdCount: created,
        updatedCount: updated,
        errorCount: errors.length,
        errors,
        finishedAt: new Date().toISOString(),
      } as never)
      .eq("id", job.id);
  } catch (e) {
    await supabase
      .from("import_jobs")
      .update({
        status: "FAILED",
        totalRows: total,
        errorCount: errors.length + 1,
        errors: [...errors, { row: 0, message: e instanceof Error ? e.message : String(e) }],
        finishedAt: new Date().toISOString(),
      } as never)
      .eq("id", job.id);
    throw e;
  }

  await supabase.from("audit_logs").insert({
    orgId,
    userId,
    action: "import.run",
    entity: "import_job",
    entityId: job.id,
    diff: { kind, filename: file.name, created, updated, errors: errors.length } as never,
  });

  return { jobId: job.id, created, updated, errors };
}
