export function validateCoordinates(
    longitude: number,
    latitude: number,
  ): void {
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
      throw new Error('Coordinates must be finite numbers');
    }
    if (longitude < -180 || longitude > 180) {
      throw new Error('Longitude must be between -180 and 180');
    }
    if (latitude < -90 || latitude > 90) {
      throw new Error('Latitude must be between -90 and 90');
    }
  }
  
  export function validateGeoJson(geojson: unknown): void {
    if (!geojson || typeof geojson !== 'object') {
      throw new Error('GeoJSON must be an object');
    }
    const obj = geojson as Record<string, unknown>;
    const type = obj.type;
    const coordinates = obj.coordinates;
  
    if (typeof type !== 'string' || !Array.isArray(coordinates)) {
      throw new Error('GeoJSON must have a valid type and coordinates array');
    }
  
    if (type === 'Point') {
      if (coordinates.length < 2) {
        throw new Error('Point coordinates must have at least [lng, lat]');
      }
      validateCoordinates(Number(coordinates[0]), Number(coordinates[1]));
      return;
    }
  
    if (type === 'LineString') {
      if (coordinates.length < 2) {
        throw new Error('LineString must have at least 2 positions');
      }
      for (const pt of coordinates) {
        if (!Array.isArray(pt) || pt.length < 2) {
          throw new Error('Invalid LineString coordinate');
        }
        validateCoordinates(Number(pt[0]), Number(pt[1]));
      }
      return;
    }
  
    if (type === 'Polygon') {
      if (coordinates.length === 0) {
        throw new Error('Polygon must have at least one linear ring');
      }
      for (const ring of coordinates) {
        if (!Array.isArray(ring) || ring.length < 4) {
          throw new Error('Polygon linear ring must have at least 4 positions');
        }
        for (const pt of ring) {
          if (!Array.isArray(pt) || pt.length < 2) {
            throw new Error('Invalid Polygon coordinate');
          }
          validateCoordinates(Number(pt[0]), Number(pt[1]));
        }
        const first = ring[0] as number[];
        const last = ring[ring.length - 1] as number[];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          throw new Error('Polygon linear ring must be closed');
        }
      }
      return;
    }
  
    throw new Error(`Unsupported GeoJSON type: ${type}`);
  }
