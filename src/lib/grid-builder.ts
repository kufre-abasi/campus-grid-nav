/**
 * Grid geometry helpers shared by the campus creation form and the map picker.
 * A campus grid is a rows x cols block of square cells (`sizeM` metres a side)
 * centred on the campus centroid. Cells are numbered SQ1..SQn, row-major.
 */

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

/** Build every cell of the grid, row-major with SQ geocodes. */
export function buildGridCells(spec: GridSpec): GridCell[] {
  const { dLat, dLng } = cellDegrees(spec);
  const [[south, west]] = gridBounds(spec);
  const cells: GridCell[] = [];
  for (let r = 0; r < spec.rows; r++) {
    for (let c = 0; c < spec.cols; c++) {
      const s = south + r * dLat;
      const w = west + c * dLng;
      cells.push({
        geocode: `SQ${r * spec.cols + c + 1}`,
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
