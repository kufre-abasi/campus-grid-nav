import { describe, expect, it } from "vitest";
import { cellDegrees, controlPointDrift, type GridSpec } from "../grid-builder";
const base: GridSpec = { centerLat: 5.0414557, centerLng: 7.9777488, rows: 630, cols: 560, sizeM: 5, code: "UNIUYO-MC" };
const pts = [{ name: "Control 1", lat: 5.0382817, lng: 7.9793151 }];
describe("control points anchor the grid", () => {
  it("allows adding a whole row on the north edge", () => {
    const { dLat } = cellDegrees(base);
    expect(controlPointDrift(base, { ...base, rows: 64, centerLat: base.centerLat + dLat / 2 }, pts)).toEqual([]);
  });
  it("rejects moving the centroid by a fraction of a cell", () => {
    expect(controlPointDrift(base, { ...base, centerLat: base.centerLat + 0.0001 }, pts)).toEqual(["Control 1"]);
  });
});
