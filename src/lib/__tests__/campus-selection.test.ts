import { describe, expect, it } from "vitest";
import { prioritizePublishedCampuses } from "../campus-selection";
import {
  controlPointOrder,
  getControlPointColor,
  getControlPointOrderLabel,
} from "../control-point-display";

describe("campus defaults", () => {
  it("defaults to a published campus rather than the first alphabetic draft", () => {
    expect(prioritizePublishedCampuses([
      { id: "draft", published: false }, { id: "live", published: true },
    ])[0]?.id).toBe("live");
  });
  it("keeps other campuses available for selection", () => {
    expect(prioritizePublishedCampuses([
      { id: "draft", published: false }, { id: "live", published: true },
    ]).map(c => c.id)).toEqual(["live", "draft"]);
  });
});

describe("survey classification", () => {
  it("recognizes stored second-order controls", () => {
    expect(controlPointOrder({ properties: { controlOrder: 2 } })).toBe(2);
  });
  it("does not invent an order for other features", () => {
    expect(controlPointOrder({ properties: { controlOrder: 1 } })).toBeUndefined();
  });
  it("provides distinct color markings for second-order controls", () => {
    const order2Light = getControlPointColor(2, "light");
    const genericLight = getControlPointColor(undefined, "light");
    expect(order2Light).not.toEqual(genericLight);
    expect(order2Light).toBe("#d97706");
  });
  it("provides human-readable classification labels", () => {
    expect(getControlPointOrderLabel(2)).toBe("Second-order control point");
    expect(getControlPointOrderLabel(undefined)).toBe("Survey control point");
  });
});