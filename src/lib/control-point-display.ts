export function controlPointOrder(geojson: unknown): number | undefined {
  if (!geojson || typeof geojson !== "object" || !("properties" in geojson)) return undefined;
  const properties = geojson.properties;
  if (!properties || typeof properties !== "object" || !("controlOrder" in properties)) return undefined;
  return properties.controlOrder === 2 ? 2 : undefined;
}