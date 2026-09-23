// Campus data: grid-based geocoding system
// Anchor: Central Administrative Block, University of Uyo, Main Campus (2XRG+CRM, Uyo)
import { formatGeocode } from "./grid-builder";

/** Study-area code for the demo dataset. */
export const AREA_CODE = "UNIUYO-MC";

export const CAMPUS_CENTER: [number, number] = [5.040782, 7.976847];

export const GRID_SIZE_M = 50;
// Approx degrees per meter
const LAT_PER_M = 1 / 111320;
const LNG_PER_M = (lat: number) => 1 / (111320 * Math.cos((lat * Math.PI) / 180));

export const GRID_ROWS = 10;
export const GRID_COLS = 10;

export interface Grid {
  id: string;
  geocode: string;
  row: number;
  col: number;
  centerLat: number;
  centerLng: number;
  bounds: [[number, number], [number, number]];
}

export interface Building {
  id: string;
  name: string;
  category: string;
  gridId: string;
  lat: number;
  lng: number;
}

export function generateGrids(): Grid[] {
  const grids: Grid[] = [];
  const dLat = GRID_SIZE_M * LAT_PER_M;
  const startLat = CAMPUS_CENTER[0] - (GRID_ROWS / 2) * dLat;
  const startLng = CAMPUS_CENTER[1] - (GRID_COLS / 2) * LNG_PER_M(CAMPUS_CENTER[0]) * GRID_SIZE_M;
  const dLng = LNG_PER_M(CAMPUS_CENTER[0]) * GRID_SIZE_M;

  let n = 1;
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const south = startLat + r * dLat;
      const west = startLng + c * dLng;
      const north = south + dLat;
      const east = west + dLng;
      grids.push({
        id: `g-${r}-${c}`,
        geocode: formatGeocode(AREA_CODE, r, c),
        row: r,
        col: c,
        centerLat: (south + north) / 2,
        centerLng: (west + east) / 2,
        bounds: [
          [south, west],
          [north, east],
        ],
      });
      n++;
    }
  }
  return grids;
}

export const GRIDS = generateGrids();

function gridAt(row: number, col: number) {
  return GRIDS.find((g) => g.row === row && g.col === col)!;
}

// Sample campus buildings placed within specific grids
export const BUILDINGS: Building[] = [
  {
    id: "b1",
    name: "Main Library",
    category: "Library",
    gridId: gridAt(5, 5).id,
    lat: gridAt(5, 5).centerLat,
    lng: gridAt(5, 5).centerLng,
  },
  {
    id: "b2",
    name: "Faculty of Engineering",
    category: "Faculty",
    gridId: gridAt(3, 4).id,
    lat: gridAt(3, 4).centerLat,
    lng: gridAt(3, 4).centerLng,
  },
  {
    id: "b3",
    name: "Faculty of Science",
    category: "Faculty",
    gridId: gridAt(4, 7).id,
    lat: gridAt(4, 7).centerLat,
    lng: gridAt(4, 7).centerLng,
  },
  {
    id: "b4",
    name: "Senate Building",
    category: "Administration",
    gridId: gridAt(6, 4).id,
    lat: gridAt(6, 4).centerLat,
    lng: gridAt(6, 4).centerLng,
  },
  {
    id: "b5",
    name: "Sports Complex",
    category: "Recreation",
    gridId: gridAt(7, 7).id,
    lat: gridAt(7, 7).centerLat,
    lng: gridAt(7, 7).centerLng,
  },
  {
    id: "b6",
    name: "Student Hostel A",
    category: "Hostel",
    gridId: gridAt(2, 6).id,
    lat: gridAt(2, 6).centerLat,
    lng: gridAt(2, 6).centerLng,
  },
  {
    id: "b7",
    name: "Main Gate",
    category: "Gate",
    gridId: gridAt(8, 2).id,
    lat: gridAt(8, 2).centerLat,
    lng: gridAt(8, 2).centerLng,
  },
  {
    id: "b8",
    name: "Computer Science Dept",
    category: "Department",
    gridId: gridAt(3, 5).id,
    lat: gridAt(3, 5).centerLat,
    lng: gridAt(3, 5).centerLng,
  },
  {
    id: "b9",
    name: "Cafeteria",
    category: "Food",
    gridId: gridAt(5, 3).id,
    lat: gridAt(5, 3).centerLat,
    lng: gridAt(5, 3).centerLng,
  },
  {
    id: "b10",
    name: "Medical Centre",
    category: "Health",
    gridId: gridAt(6, 8).id,
    lat: gridAt(6, 8).centerLat,
    lng: gridAt(6, 8).centerLng,
  },
];

export function findGridByCoord(lat: number, lng: number): Grid | null {
  return (
    GRIDS.find(
      (g) =>
        lat >= g.bounds[0][0] &&
        lat <= g.bounds[1][0] &&
        lng >= g.bounds[0][1] &&
        lng <= g.bounds[1][1],
    ) ?? null
  );
}
