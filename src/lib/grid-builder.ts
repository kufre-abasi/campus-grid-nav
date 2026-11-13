/**
 * Grid geometry helpers shared by the campus creation form and the map picker.
 * A campus grid is a rows x cols block of square cells (`sizeM` metres a side)
 * centred on the campus centroid. Cells are coded <AREA>-<ROW LETTER><COL NUMBER>, e.g. UNIUYO-MC-A01.
 */

import { roundCoord } from "./coords";

export const M_PER_DEG_LAT = 111_320;

export function mPerDegLng(lat: number) {
  return 111_320 * Math.cos((lat * Math.PI) / 180);
}

export interface GridSpec {
  centerLat: number;
  centerLng: number;
  rows: number;
  cols: number;
  sizeM: number;
  /** Study-area code used as the geocode prefix, e.g. "UNIUYO-MC". */
  code?: string | null;
}

export const DEFAULT_AREA_CODE = "CAMPUS";

/** Normalise a user-typed study-area code: upper case, letters/digits/dashes. */
export function normalizeAreaCode(code: string | null | undefined) {
  const clean = (code ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return clean || DEFAULT_AREA_CODE;
}

const STOP = new Set(["OF", "THE", "AND", "FOR", "AT"]);

/**
 * Suggest a study-area code from a campus name.
 * "University of Uyo — Main Campus" -> "UU-MC" (editable by the admin).
 */
export function deriveAreaCode(name: string) {
  const segments = name
    .split(/[—–\-,|/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parts = segments.slice(0, 2).map((seg) => {
    const words = seg
      .split(/\s+/)
      .map((w) => w.replace(/[^A-Za-z0-9]/g, "").toUpperCase())
      .filter((w) => w && !STOP.has(w));
    if (!words.length) return "";
    if (words.length === 1) return words[0].slice(0, 6);
    return words.map((w) => w[0]).join("");
  });
  return normalizeAreaCode(parts.filter(Boolean).join("-"));
}

/** Row label: 0 -> "A", 25 -> "Z", 26 -> "AA". */
export function rowLabel(row: number) {
  let n = Math.max(0, Math.floor(row));
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Column label: 0 -> "01", 11 -> "12", zero-padded to at least 2 digits. */
export function colLabel(col: number) {
  return String(Math.max(0, Math.floor(col)) + 1).padStart(2, "0");
}

/** Structured geocode for a cell, e.g. "UNIUYO-MC-A01". */
export function formatGeocode(code: string | null | undefined, row: number, col: number) {
  return `${normalizeAreaCode(code)}-${rowLabel(row)}${colLabel(col)}`;
}

export interface GridCell {
  geocode: string;
  row: number;
  col: number;
  centerLat: number;
  centerLng: number;
  bounds: [[number, number], [number, number]];
}

/** Degrees covered by one cell at a given latitude. */
export function cellDegrees(spec: Pick<GridSpec, "centerLat" | "sizeM">) {
  return {
    dLat: spec.sizeM / M_PER_DEG_LAT,
    dLng: spec.sizeM / mPerDegLng(spec.centerLat || 0.0001),
  };
}

/** Outer bounds of the whole grid: [[south, west], [north, east]]. */
export function gridBounds(spec: GridSpec): [[number, number], [number, number]] {
  const { dLat, dLng } = cellDegrees(spec);
  const halfLat = (spec.rows * dLat) / 2;
  const halfLng = (spec.cols * dLng) / 2;
  return [
    [spec.centerLat - halfLat, spec.centerLng - halfLng],
    [spec.centerLat + halfLat, spec.centerLng + halfLng],
  ];
}

/** Build every cell of the grid, row-major with structured geocodes. */
export function buildGridCells(spec: GridSpec): GridCell[] {
  const { dLat, dLng } = cellDegrees(spec);
  const [[south, west]] = gridBounds(spec);
  const cells: GridCell[] = [];
  for (let r = 0; r < spec.rows; r++) {
    for (let c = 0; c < spec.cols; c++) {
      const s = south + r * dLat;
      const w = west + c * dLng;
      cells.push({
        geocode: formatGeocode(spec.code, r, c),
        row: r,
        col: c,
        centerLat: s + dLat / 2,
        centerLng: w + dLng / 2,
        bounds: [
          [s, w],
          [s + dLat, w + dLng],
        ],
      });
    }
  }
  return cells;
}

/**
 * Convert an arbitrary dragged rectangle into a whole-cell grid spec:
 * the area is snapped up to the nearest full cell in each direction.
 */
export function specFromBounds(
  bounds: [[number, number], [number, number]],
  sizeM: number,
  limit = 4000,
): GridSpec {
  const [[south, west], [north, east]] = bounds;
  const centerLat = (south + north) / 2;
  const centerLng = (west + east) / 2;
  const { dLat, dLng } = cellDegrees({ centerLat, sizeM });
  let rows = Math.max(1, Math.round(Math.abs(north - south) / dLat));
  let cols = Math.max(1, Math.round(Math.abs(east - west) / dLng));
  while (rows * cols > limit) {
    if (rows >= cols) rows--;
    else cols--;
  }
  return { centerLat, centerLng, rows, cols, sizeM };
}

/** Approximate ground coverage of the grid, in metres. */
export function gridCoverage(spec: GridSpec) {
  return { widthM: spec.cols * spec.sizeM, heightM: spec.rows * spec.sizeM };
}

/* ------------------------------------------------------------------ *
 * Geocoding, extension planning and export helpers
 * ------------------------------------------------------------------ */

export interface ExistingCell {
  id: string;
  geocode: string;
  row: number;
  col: number;
  centerLat: number;
  centerLng: number;
}

/** Which cell of `spec` a coordinate falls in (null when outside). */
export function geocodeAt(spec: GridSpec, lat: number, lng: number): string | null {
  const { dLat, dLng } = cellDegrees(spec);
  const [[south, west]] = gridBounds(spec);
  const row = Math.floor((lat - south) / dLat);
  const col = Math.floor((lng - west) / dLng);
  if (row < 0 || row >= spec.rows || col < 0 || col >= spec.cols) return null;
  return formatGeocode(spec.code, row, col);
}

/**
 * Plan an extension/resize of an existing campus grid.
 * Existing cells are matched to the new layout by centre proximity so labels
 * and notes survive renumbering; anything left over is reported as orphaned.
 */
export function planGridExtension(existing: ExistingCell[], spec: GridSpec) {
  const cells = buildGridCells(spec);
  const { dLat, dLng } = cellDegrees(spec);
  const [[south, west]] = gridBounds(spec);
  // Index existing cells by the new-layout slot their centre falls in (O(n)).
  const slot = new Map<string, ExistingCell>();
  const orphans: ExistingCell[] = [];
  for (const e of existing) {
    const r = Math.floor((e.centerLat - south) / dLat);
    const c = Math.floor((e.centerLng - west) / dLng);
    const cLat = south + (r + 0.5) * dLat;
    const cLng = west + (c + 0.5) * dLng;
    const key = `${r}:${c}`;
    if (
      r < 0 || c < 0 || r >= spec.rows || c >= spec.cols ||
      Math.abs(e.centerLat - cLat) >= dLat / 2 ||
      Math.abs(e.centerLng - cLng) >= dLng / 2 ||
      slot.has(key)
    ) {
      orphans.push(e);
      continue;
    }
    slot.set(key, e);
  }
  const assignments: { id: string; from: ExistingCell; to: GridCell }[] = [];
  const updates: { id: string; from: ExistingCell; to: GridCell }[] = [];
  const inserts: GridCell[] = [];

  for (const cell of cells) {
    const match = slot.get(`${cell.row}:${cell.col}`);
    if (match) {
      assignments.push({ id: match.id, from: match, to: cell });
      if (match.geocode !== cell.geocode || match.row !== cell.row || match.col !== cell.col) {
        updates.push({ id: match.id, from: match, to: cell });
      }
    } else {
      inserts.push(cell);
    }
  }
  const pool = orphans;

  return {
    cells,
    inserts,
    assignments,
    updates,
    orphans: pool,
    unchanged: cells.length - inserts.length - updates.length,
  };
}

/** CSV of generated cells (geocode, row, col, centre, corner bounds) with uniform 4-decimal coordinates. */
export function cellsToCsv(cells: GridCell[]): string {
  const head = "geocode,row,col,centerLat,centerLng,south,west,north,east";
  const rows = cells.map((c) =>
    [
      c.geocode,
      c.row,
      c.col,
      c.centerLat.toFixed(4),
      c.centerLng.toFixed(4),
      c.bounds[0][0].toFixed(4),
      c.bounds[0][1].toFixed(4),
      c.bounds[1][0].toFixed(4),
      c.bounds[1][1].toFixed(4),
    ].join(","),
  );
  return [head, ...rows].join("\n");
}

/** GeoJSON FeatureCollection of cell polygons with uniform 4-decimal coordinates. */
export function cellsToGeoJson(cells: GridCell[], campusName = "campus") {
  return {
    type: "FeatureCollection",
    name: `${campusName} grid`,
    features: cells.map((c) => {
      const [[s, w], [n, e]] = c.bounds;
      return {
        type: "Feature",
        properties: {
          geocode: c.geocode,
          row: c.row,
          col: c.col,
          centerLat: roundCoord(c.centerLat),
          centerLng: roundCoord(c.centerLng),
        },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [roundCoord(w), roundCoord(s)],
              [roundCoord(e), roundCoord(s)],
              [roundCoord(e), roundCoord(n)],
              [roundCoord(w), roundCoord(n)],
              [roundCoord(w), roundCoord(s)],
            ],
          ],
        },
      };
    }),
  };
}

/** Browser download helper for exports. */
export function downloadText(filename: string, content: string, mime = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Centre of the cell containing a point, or null when it is off-grid. */
export function cellCenterAt(spec: GridSpec, lat: number, lng: number) {
  const { dLat, dLng } = cellDegrees(spec);
  const [[south, west]] = gridBounds(spec);
  const row = Math.floor((lat - south) / dLat);
  const col = Math.floor((lng - west) / dLng);
  if (row < 0 || col < 0 || row >= spec.rows || col >= spec.cols) return null;
  return { lat: south + (row + 0.5) * dLat, lng: west + (col + 0.5) * dLng };
}

/**
 * Surveyed control points anchor the grid: after a resize, each control point
 * must sit in a cell whose centre has not moved (tolerance in metres).
 * Returns the names of control points whose cell would shift.
 */
export function controlPointDrift(
  before: GridSpec,
  after: GridSpec,
  points: { name: string; lat: number; lng: number }[],
  toleranceM = 0.5,
): string[] {
  return points
    .filter((p) => {
      const a = cellCenterAt(before, p.lat, p.lng);
      if (!a) return false;
      const b = cellCenterAt(after, p.lat, p.lng);
      if (!b) return true;
      const dy = (a.lat - b.lat) * M_PER_DEG_LAT;
      const dx = (a.lng - b.lng) * mPerDegLng(a.lat);
      return Math.hypot(dx, dy) > toleranceM;
    })
    .map((p) => p.name);
}

/**
 * When `after` only adds whole cells around `before` (same cell size), return
 * how many rows/cols were added on each side; otherwise null.
 */
export function edgeExtension(before: GridSpec, after: GridSpec) {
  if (before.sizeM !== after.sizeM) return null;
  const { dLat, dLng } = cellDegrees(before);
  const [[s0, w0]] = gridBounds(before);
  const [[s1, w1]] = gridBounds(after);
  const south = (s0 - s1) / dLat;
  const west = (w0 - w1) / dLng;
  const rs = Math.round(south);
  const rw = Math.round(west);
  if (Math.abs(south - rs) > 0.01 || Math.abs(west - rw) > 0.01) return null;
  const north = after.rows - before.rows - rs;
  const east = after.cols - before.cols - rw;
  if (rs < 0 || rw < 0 || north < 0 || east < 0) return null;
  return { south: rs, west: rw, north, east };
}
