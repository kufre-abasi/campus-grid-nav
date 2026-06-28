-- Enable PostGIS once per database.
CREATE EXTENSION IF NOT EXISTS postgis;

-- All Prisma-managed tables are created by `prisma migrate dev` after this file.
-- After the initial Prisma migration runs, add geometry columns:
--   ALTER TABLE "Grid"     ADD COLUMN geom geometry(Polygon, 4326);
--   ALTER TABLE "Building" ADD COLUMN geom geometry(Point, 4326);
--   ALTER TABLE "Feature"  ADD COLUMN geom geometry(Geometry, 4326);
--   CREATE INDEX grid_geom_gist     ON "Grid"     USING GIST (geom);
--   CREATE INDEX building_geom_gist ON "Building" USING GIST (geom);
--   CREATE INDEX feature_geom_gist  ON "Feature"  USING GIST (geom);
-- Populate from lat/lng with:
--   UPDATE "Building" SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326);
