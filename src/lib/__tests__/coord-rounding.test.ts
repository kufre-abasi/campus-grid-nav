import { describe, expect, it } from "vitest";
import { roundCoord, formatCoord } from "../coords";
import { cellsToCsv, cellsToGeoJson, buildGridCells } from "../grid-builder";

describe("coordinate rounding and uniformity", () => {
  it("rounds coordinates to 4 decimal places", () => {
    expect(roundCoord(5.04071234)).toBe(5.0407);
    expect(roundCoord(7.97689999)).toBe(7.9769);
    expect(roundCoord(5.04)).toBe(5.04);
    expect(roundCoord(null)).toBeNull();
    expect(roundCoord(undefined)).toBeNull();
  });

  it("formats coordinates to uniform 4 decimal places string", () => {
    expect(formatCoord(5.04071234)).toBe("5.0407");
    expect(formatCoord(5.04)).toBe("5.0400");
    expect(formatCoord(null)).toBe("");
  });

  it("exports CSV with 4 decimal places for all coordinate columns", () => {
    const cells = buildGridCells({
      centerLat: 5.04071234,
      centerLng: 7.97681234,
      rows: 2,
      cols: 2,
      sizeM: 5,
      code: "TEST",
    });

    const csv = cellsToCsv(cells);
    const lines = csv.split("\n");
    expect(lines[0]).toBe("geocode,row,col,centerLat,centerLng,south,west,north,east");

    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(",");
      // Check centerLat, centerLng, south, west, north, east
      for (let col = 3; col <= 8; col++) {
        const val = parts[col];
        const decimals = val.split(".")[1];
        expect(decimals.length).toBe(4);
      }
    }
  });

  it("exports GeoJSON with 4 decimal places for coordinates", () => {
    const cells = buildGridCells({
      centerLat: 5.04071234,
      centerLng: 7.97681234,
      rows: 1,
      cols: 1,
      sizeM: 5,
      code: "TEST",
    });

    const geojson = cellsToGeoJson(cells, "Test Campus");
    const feature = geojson.features[0];
    expect(feature.properties.centerLat).toBe(5.0407);
    expect(feature.properties.centerLng).toBe(7.9768);

    const coords = feature.geometry.coordinates[0];
    for (const [lng, lat] of coords) {
      expect(String(lng).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(4);
      expect(String(lat).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(4);
    }
  });
});
