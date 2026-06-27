# GeoGrid Campus — Backend Roadmap (NestJS)

This roadmap describes building a production NestJS backend to power the
GeoGrid Campus frontend (grid-based geocoding, navigation, GIS editing,
history, reviews, and admin tooling).

The frontend currently uses `localStorage` for history / saved routes /
reviews and the public OSRM demo server for routing. The backend replaces
those with authenticated, persistent, multi-tenant APIs.

---

## 1. Goals

- Persist campus spatial data (grids, buildings, features) in PostGIS.
- Serve forward/reverse geocoding and routing through stable, versioned APIs.
- Authenticate users; gate editing/admin endpoints behind RBAC.
- Collect navigation telemetry and reviews to improve route quality.
- Be deployable as Docker containers behind a reverse proxy (Nginx / Traefik).

## 2. Tech Stack

| Layer            | Choice                                         |
| ---------------- | ---------------------------------------------- |
| Runtime          | Node.js 20 LTS                                 |
| Framework        | NestJS 10 (Express adapter)                    |
| ORM              | Prisma (with `postgis` extension)              |
| Database         | PostgreSQL 16 + PostGIS 3                      |
| Cache / queues   | Redis 7 + BullMQ                               |
| Routing engine   | Self-hosted OSRM (foot/bike/car profiles)      |
| Auth             | JWT (access + refresh) via `@nestjs/jwt`       |
| Validation       | `class-validator` + `class-transformer`        |
| API docs         | `@nestjs/swagger` (OpenAPI 3)                  |
| Observability    | pino logger, OpenTelemetry, Prometheus metrics |
| Testing          | Jest (unit) + Supertest (e2e)                  |
| CI/CD            | GitHub Actions → Docker → Fly.io / Railway / K8s |

## 3. Domain Model

```text
User (id, email, passwordHash, role[USER|EDITOR|ADMIN], createdAt)
Campus (id, name, centerLat, centerLng, gridRows, gridCols, gridSizeM)
Grid (id, campusId, geocode "SQ1", row, col, geom POLYGON)
Building (id, campusId, gridId, name, category, geom POINT, metadata jsonb)
Feature (id, campusId, type[POINT|LINE|POLYGON], name, category, geom GEOMETRY, createdBy)
Route (id, userId, originLat, originLng, destBuildingId, profile, distanceM, durationS, polyline, createdAt)
SavedRoute (id, userId, name, destBuildingId, profile, createdAt)
HistoryEntry (id, userId, buildingId, gridId, ts)
Review (id, userId, buildingId, routeId, rating 1-5, comment, ts)
AuditLog (id, userId, action, entity, entityId, diff jsonb, ts)
```

All geometry columns use SRID 4326. Add GIST indexes on every `geom`.

## 4. Module Layout

```text
src/
├── main.ts
├── app.module.ts
├── common/        guards, interceptors, pipes, decorators
├── prisma/        PrismaService + module
├── auth/          login, refresh, JWT strategy, RolesGuard
├── users/         profile, role management (admin)
├── campus/        CRUD for Campus + Grid generation
├── buildings/     CRUD, search
├── features/      GIS editing (admin/editor only)
├── geocoding/     forward + reverse endpoints
├── routing/       OSRM client + caching + step humanizer
├── history/       per-user visit history
├── saved-routes/  per-user saved routes
├── reviews/       collect + aggregate route feedback
├── analytics/     aggregate stats for admin dashboard
└── health/        liveness / readiness probes
```

## 5. REST API (v1)

All endpoints prefixed `/api/v1`. JSON request/response. Errors follow
RFC 7807 (`application/problem+json`).

### Auth
- `POST /auth/register` — email + password
- `POST /auth/login` — returns `{ accessToken, refreshToken }`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET  /auth/me`

### Campus & Geocoding (public read)
- `GET  /campus/:id` — metadata
- `GET  /campus/:id/grid` — full grid as GeoJSON FeatureCollection
- `GET  /campus/:id/buildings?q=...&category=...` — forward geocoding
- `GET  /campus/:id/geocode?lat=&lng=` — reverse geocoding (returns SQ cell)
- `GET  /campus/:id/grid/:geocode` — resolve `SQ42` → polygon + center

### Routing (authenticated)
- `POST /routing/route`
  Body: `{ origin: [lat,lng], destinationBuildingId, profile: "foot"|"bike"|"car" }`
  Returns: `{ polyline, distanceM, durationS, steps[] }`
  Server-side: call OSRM, humanize steps, cache by `(o,d,profile)` in Redis for 60s,
  write `Route` row asynchronously via BullMQ.

### Personal data (authenticated)
- `GET    /history`             — paginated
- `DELETE /history/:id`
- `DELETE /history`             — clear all
- `GET    /saved-routes`
- `POST   /saved-routes`
- `DELETE /saved-routes/:id`
- `POST   /reviews`             — `{ routeId, rating, comment }`
- `GET    /reviews/me`

### Admin / Editor (RolesGuard)
- `POST   /buildings`           EDITOR+
- `PATCH  /buildings/:id`       EDITOR+
- `DELETE /buildings/:id`       ADMIN
- `POST   /features`            EDITOR+ (point/line/polygon GeoJSON)
- `PATCH  /features/:id`        EDITOR+
- `DELETE /features/:id`        EDITOR+
- `GET    /admin/analytics`     ADMIN — aggregated visits, top destinations, avg ratings
- `GET    /admin/audit-log`     ADMIN

## 6. Cross-Cutting Concerns

- **Validation**: every DTO uses `class-validator`; `ValidationPipe` global
  with `whitelist: true, forbidNonWhitelisted: true`.
- **Auth**: `JwtAuthGuard` global with `@Public()` decorator opt-out.
  `RolesGuard` + `@Roles('ADMIN')` for privileged routes.
- **Rate limiting**: `@nestjs/throttler` — 60 req/min anonymous, 600/min auth.
- **CORS**: allowlist the frontend origin only.
- **Caching**: Redis cache for geocoding lookups and routing responses.
- **Background jobs (BullMQ)**:
  - `route.persist` — write Route + History after a successful routing call.
  - `analytics.rollup` — nightly aggregation into materialized views.
- **Audit log**: interceptor on all editor/admin writes.
- **Security**: helmet, CSRF for cookie flows, bcrypt (cost 12) for passwords,
  refresh-token rotation with reuse detection.

## 7. Frontend Integration

Replace `localStorage` writes and `router.project-osrm.org` calls with the
backend. Minimum changes:

1. Add an API client (`src/lib/api.ts`) wrapping `fetch` with JWT injection
   and auto-refresh on 401.
2. Replace `HISTORY_KEY` / `SAVED_KEY` / `REVIEWS_KEY` localStorage calls in
   `src/routes/index.tsx` with React Query hooks against `/history`,
   `/saved-routes`, `/reviews`.
3. Replace `fetchRoute()` in `src/routes/index.tsx` with `POST /routing/route`.
4. Replace the hard-coded `isAdmin` toggle in `src/lib/admin.tsx` with the
   role on `/auth/me`.
5. Add `/login` and `/register` routes using the existing TanStack Router setup.

## 8. Delivery Phases

### Phase 1 — Foundations (week 1-2)
- Nest scaffolding, Prisma + Postgres + PostGIS in Docker Compose
- Auth module (register / login / refresh / RBAC)
- CI: lint, typecheck, unit tests, Docker build

### Phase 2 — Spatial Core (week 3-4)
- Campus/Grid/Building entities, seed migration from current
  `src/lib/campus-data.ts` mock
- Forward + reverse geocoding endpoints
- Swagger docs published at `/docs`

### Phase 3 — Routing (week 5)
- Self-host OSRM (Docker) with foot/bike/car profiles
- `/routing/route` with step humanization (port `humanizeStep` from frontend)
- Redis cache + persisted `Route` rows

### Phase 4 — User Data (week 6)
- History, Saved Routes, Reviews endpoints
- Frontend cut-over from localStorage

### Phase 5 — Admin & GIS Editing (week 7)
- Features module (GeoJSON in/out)
- Audit log
- Admin analytics endpoint + simple dashboard route

### Phase 6 — Hardening (week 8)
- Rate limiting, helmet, error normalization
- e2e test suite (Supertest)
- Observability: pino → Loki, Prometheus metrics, Grafana dashboard
- Production deploy (Fly.io / Railway / K8s) with managed Postgres+PostGIS

## 9. Non-Goals (v1)

- Real-time multi-user editing (CRDT) — out of scope.
- Mobile push notifications — defer to v2.
- Indoor routing / floor plans — defer to v2.
- ML-based ETA correction from review data — gather data now, model later.

## 10. Open Questions

- Multi-campus tenancy: separate DB per campus or shared with `campusId`?
  Recommend shared with row-level `campusId` until > 10 campuses.
- Anonymous routing allowed? Recommend yes (rate-limited) for kiosk use,
  but history/reviews/saved-routes always require auth.
- OSRM custom profiles for pedestrian-only campus paths — requires
  contributing campus footpaths back to OpenStreetMap or maintaining a
  private OSM extract.
