import { PrismaClient } from '@prisma/client';

describe('PostGIS Spatial Integrity (e2e)', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('confirms PostGIS extension is available', async () => {
    const result = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'postgis'
    `;
    expect(result.length).toBe(1);
    expect(result[0].extname).toBe('postgis');
  });

  it('validates a proper polygon and SRID 4326', async () => {
    const result = await prisma.$queryRaw<
      Array<{ isValid: boolean; srid: number }>
    >`
      SELECT
        ST_IsValid(
          ST_GeomFromText(
            'POLYGON((0 0, 10 0, 10 10, 0 10, 0 0))',
            4326
          )
        ) AS "isValid",
        ST_SRID(
          ST_SetSRID(ST_MakePoint(7.85, 5.03), 4326)
        ) AS srid
    `;
    expect(result[0].isValid).toBe(true);
    expect(result[0].srid).toBe(4326);
  });

  it('identifies a self-intersecting polygon as invalid', async () => {
    const result = await prisma.$queryRaw<
      Array<{ isValid: boolean; reason: string }>
    >`
      SELECT
        ST_IsValid(
          ST_GeomFromGeoJSON(
            '{"type":"Polygon","coordinates":[[[0,0],[2,2],[0,2],[2,0],[0,0]]]}'
          )
        ) AS "isValid",
        ST_IsValidReason(
          ST_GeomFromGeoJSON(
            '{"type":"Polygon","coordinates":[[[0,0],[2,2],[0,2],[2,0],[0,0]]]}'
          )
        ) AS reason
    `;
    expect(result[0].isValid).toBe(false);
    expect(result[0].reason).toMatch(/Self-intersection/i);
  });

  it('distinguishes ST_Contains vs ST_Covers on polygon boundaries', async () => {
    const result = await prisma.$queryRaw<
      Array<{ label: string; contains: boolean; covers: boolean }>
    >`
      WITH area AS (
        SELECT ST_GeomFromText(
          'POLYGON((0 0, 10 0, 10 10, 0 10, 0 0))',
          4326
        ) AS geom
      ),
      points AS (
        SELECT 'inside' AS label, ST_SetSRID(ST_MakePoint(5, 5), 4326) AS geom
        UNION ALL
        SELECT 'boundary' AS label, ST_SetSRID(ST_MakePoint(0, 5), 4326)
        UNION ALL
        SELECT 'outside' AS label, ST_SetSRID(ST_MakePoint(15, 5), 4326)
      )
      SELECT
        points.label,
        ST_Contains(area.geom, points.geom) AS contains,
        ST_Covers(area.geom, points.geom) AS covers
      FROM area
      CROSS JOIN points
    `;

    const byLabel = Object.fromEntries(result.map((r) => [r.label, r]));
    expect(byLabel.inside).toEqual({ label: 'inside', contains: true, covers: true });
    expect(byLabel.boundary).toEqual({ label: 'boundary', contains: false, covers: true });
    expect(byLabel.outside).toEqual({ label: 'outside', contains: false, covers: false });
  });
});