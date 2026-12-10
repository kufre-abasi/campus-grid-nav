import { validateCoordinates, validateGeoJson } from './coordinates';

describe('Coordinate validation', () => {
  it('accepts valid longitude and latitude', () => {
    expect(() => {
      validateCoordinates(7.85, 5.03);
    }).not.toThrow();
  });

  it('rejects longitude outside the valid range', () => {
    expect(() => {
      validateCoordinates(200, 5.03);
    }).toThrow();
  });

  it('rejects latitude outside the valid range', () => {
    expect(() => {
      validateCoordinates(7.85, 100);
    }).toThrow();
  });

  it('rejects non-finite values', () => {
    expect(() => {
      validateCoordinates(Number.NaN, 5.03);
    }).toThrow();
    expect(() => {
      validateCoordinates(7.85, Number.POSITIVE_INFINITY);
    }).toThrow();
  });
});

describe('GeoJSON validation', () => {
  it('accepts a valid GeoJSON Point', () => {
    expect(() => {
      validateGeoJson({ type: 'Point', coordinates: [7.85, 5.03] });
    }).not.toThrow();
  });

  it('rejects malformed GeoJSON', () => {
    expect(() => {
      validateGeoJson({ type: 'Point', coordinates: [] });
    }).toThrow();
    expect(() => {
      validateGeoJson({
        type: 'Polygon',
        coordinates: [
          [
            [7.85, 5.03],
            [7.86, 5.03],
            [7.86, 5.04],
            [7.85, 5.04],
          ],
        ],
      });
    }).toThrow(/closed/i);
  });
});
