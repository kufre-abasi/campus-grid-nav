/** Stored display colors are six-digit hex values; null preserves legacy category styling. */
export const DEFAULT_FEATURE_COLOR = "#ae509c";

export function validFeatureColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}