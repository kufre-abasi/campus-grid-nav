import { describe, expect, it } from "vitest";
import { prioritizePublishedCampuses } from "../campus-selection";
import { controlPointOrder } from "../control-point-display";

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
});