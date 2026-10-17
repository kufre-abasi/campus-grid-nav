export function controlPointOrder(geojson: unknown): number | undefined {
  if (!geojson || typeof geojson !== "object" || !("properties" in geojson)) return undefined;
  const properties = (geojson as { properties?: Record<string, unknown> }).properties;
  if (!properties || typeof properties !== "object" || !("controlOrder" in properties)) return undefined;
  return properties.controlOrder === 2 ? 2 : undefined;
}

/**
 * Returns distinct color markings for control point classifications.
 */
export function getControlPointColor(
  order?: number,
  theme: "light" | "dark" = "light",
): string {
  if (order === 2) {
    // Second-order control point: Geodetic Amber / Gold
    return theme === "dark" ? "#fbbf24" : "#d97706";
  }
  if (order === 1) {
    // First-order control point: Crimson / Ruby
    return theme === "dark" ? "#fb7185" : "#e11d48";
  }
  if (order === 3) {
    // Third-order control point: Sapphire / Royal Blue
    return theme === "dark" ? "#60a5fa" : "#2563eb";
  }
  // Generic unclassified control point: Olive Green
  return theme === "dark" ? "#34d399" : "#059669";
}

/**
 * Returns a human-friendly label for a control point order.
 */
export function getControlPointOrderLabel(order?: number): string {
  if (order === 1) return "First-order control point";
  if (order === 2) return "Second-order control point";
  if (order === 3) return "Third-order control point";
  return "Survey control point";
}