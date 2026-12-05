# GeoGrid Campus — Backend (NestJS)

Production-leaning NestJS backend that powers the GeoGrid Campus frontend.
Implements grid-based geocoding, OSRM-backed routing with Redis caching,
authenticated history/saved-routes/reviews, GIS feature editing for editors,
and admin analytics.


## Stack_

- NestJS 10 + Express
- Prisma 5 + PostgreSQL 16 + PostGIS 3
- Redis 7 (route cache, future BullMQ jobs)
- Passport (JWT + Google OAuth 2.0)
- Swagger / OpenAPI at `/docs`
- Jest unit tests + Supertest e2e
- Docker Compose for Postgres/Redis/OSRM

## Quick start

```bash
cd backend
cp .env.example .env
# edit Google OAuth creds in .env

docker compose up -d postgres redis
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run seed
npm run start:dev
# http://localhost:3001/docs
```

## Self-hosting OSRM (optional)

The default `OSRM_BASE_URL` points at the public demo. For production, build
a campus-region extract and run the bundled OSRM container:

```bash
# Pre-process once:
mkdir -p backend/osrm-data
curl -L https://download.geofabrik.de/.../your-region.osm.pbf -o backend/osrm-data/region.osm.pbf
docker run --rm -v "$(pwd)/backend/osrm-data:/data" osrm/osrm-backend \
  osrm-extract -p /opt/foot.lua /data/region.osm.pbf
docker run --rm -v "$(pwd)/backend/osrm-data:/data" osrm/osrm-backend \
  osrm-partition /data/region.osrm
docker run --rm -v "$(pwd)/backend/osrm-data:/data" osrm/osrm-backend \
  osrm-customize /data/region.osrm

docker compose --profile osrm up -d
# point OSRM_BASE_URL=http://localhost:5000
```

## Important endpoints

| Method | Path                                   | Auth    | Notes                                             |
| ------ | -------------------------------------- | ------- | ------------------------------------------------- |
| POST   | `/api/v1/auth/register`                | Public  | email + password                                  |
| POST   | `/api/v1/auth/login`                   | Public  |                                                   |
| GET    | `/api/v1/auth/google`                  | Public  | starts OAuth                                      |
| GET    | `/api/v1/auth/google/callback`         | Public  | redirects to `FRONTEND_AUTH_REDIRECT` with tokens |
| POST   | `/api/v1/auth/refresh`                 | Public  | rotates refresh tokens                            |
| GET    | `/api/v1/campus/:id/grid`              | Public  | full grid as GeoJSON                              |
| GET    | `/api/v1/campus/:id/geocode?lat=&lng=` | Public  | reverse geocode                                   |
| GET    | `/api/v1/campus/:id/grid/:geocode`     | Public  | forward geocode                                   |
| GET    | `/api/v1/buildings?q=…`                | Public  | building search                                   |
| POST   | `/api/v1/routing/route`                | User    | Redis-cached, logs analytics                      |
| GET    | `/api/v1/history`                      | User    |                                                   |
| GET    | `/api/v1/saved-routes`                 | User    |                                                   |
| POST   | `/api/v1/reviews`                      | User    |                                                   |
| POST   | `/api/v1/buildings`                    | Editor+ |                                                   |
| POST   | `/api/v1/features`                     | Editor+ | GeoJSON in/out                                    |
| GET    | `/api/v1/admin/analytics`              | Admin   | top destinations, profile/source mix, avg rating  |

## Caching

`RoutingService` keys routes by `(profile, lat, lng, lat, lng)` rounded to
5 decimal places. TTL configurable via `ROUTE_CACHE_TTL_SECONDS` (default
60s). A cache hit returns `source: "cache"` and is still recorded in the
`Route` analytics table.

## Analytics

Every successful `/routing/route` call writes a `Route` row asynchronously
(non-blocking). `/admin/analytics` aggregates totals, per-profile mix,
cache/osrm/fallback distribution, and top destinations.

## Tests

```bash
npm test           # unit
npm run test:e2e   # health smoke
```

CI runs both on every push (`.github/workflows/backend-ci.yml`).

## Connecting the frontend

1. Add `VITE_API_BASE_URL=http://localhost:3001/api/v1` to the frontend env.
2. Replace `localStorage`-backed history/saved/reviews calls in
   `src/routes/index.tsx` with `fetch(`${API}/history`)` etc.
3. Replace `fetchRoute()` with `POST /routing/route`.
4. Use the admin role from `/auth/me` instead of the manual toggle in
   `src/lib/admin.tsx`.

## Migration → PostGIS geometry

Prisma stores `lat/lng` as floats. After the initial Prisma migration runs,
apply the geometry follow-up in `prisma/migrations/0001_init/migration.sql`
to add `geom` columns and GIST indexes on Grid/Building/Feature, then
backfill from lat/lng.
