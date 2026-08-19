# SaaS Upgrade Plan

Turn the current single-campus app into a proper multi-tenant SaaS with tiered admin access, bulk Excel ingestion for grids/buildings/features, and full CRUD for individual records.

## 1. Tenancy & Roles (backend)

Extend `backend/prisma/schema.prisma`:

- New `Organization` (tenant) model. All `Campus`, `Grid`, `Building`, `Feature`, `Route`, `SavedRoute` get `orgId`.
- `Membership` join: `userId` + `orgId` + `role` enum (`OWNER`, `ADMIN`, `EDITOR`, `VIEWER`).
- Keep global `User.role` for platform staff (`SUPERADMIN`, `USER`).

Add:

- `OrgGuard` + `@OrgRole('ADMIN'|'EDITOR'|...)` decorator resolved from JWT (`orgId` claim + membership lookup, cached in Redis).
- `/orgs` CRUD (create/join/switch), `/orgs/:id/members` (invite, change role, remove).
- Every existing controller (campus, buildings, features, grids, routing, analytics) scoped by `orgId` via Prisma middleware.

Access matrix:
| Action | VIEWER | EDITOR | ADMIN | OWNER |
| Read map/routes | ✓ | ✓ | ✓ | ✓ |
| Edit buildings/features/footpaths | – | ✓ | ✓ | ✓ |
| Bulk upload / grid editor | – | ✓ | ✓ | ✓ |
| Manage members & billing | – | – | ✓ | ✓ (billing OWNER only) |
| Delete org | – | – | – | ✓ |

## 2. Excel Ingestion

New module `backend/src/imports/`:

- `POST /imports/grids` (multipart, xlsx/csv) → parses with `exceljs`, validates via Zod, upserts `Grid` rows keyed by `(orgId, campusId, row, col)`.
- Same endpoint pattern for `/imports/buildings` and `/imports/features` (WKT or lat/lng columns).
- Returns a `ImportJob` record with per-row status (`created`/`updated`/`skipped`/`error` + message) so the UI can show a result table.
- Downloadable template endpoint `GET /imports/templates/:kind.xlsx` generated on the fly.

Column contracts (documented in README):

- Grids: `row, col, centerLat, centerLng, label?, notes?`
- Buildings: `name, category, lat, lng, description?, gridRow?, gridCol?`
- Features: `type, name?, geometryWKT` (LINESTRING for footpaths, POLYGON for zones, POINT for POIs).

## 3. Individual CRUD

Round out existing controllers with `PATCH /:id` and `DELETE /:id` scoped by org+role, plus optimistic concurrency (`updatedAt` check) to avoid clobbering concurrent admin edits. Every write emits an `AuditLog` entry (already in schema) with `actorId`, `entity`, `before`, `after`.

## 4. Frontend

New routes under `src/routes/`:

- `admin/index.tsx` — org dashboard (stats: buildings, features, active users, recent imports).
- `admin/members.tsx` — invite / role change UI.
- `admin/imports.tsx` — drag-drop xlsx, shows job progress + row-level errors, template downloads.
- `admin/grids.tsx` — table + inline edit for cells, "Add cell" form, delete with confirm.
- `admin/buildings.tsx`, `admin/features.tsx` — searchable tables with inline edit, geometry preview on mini-map.
- `admin/settings.tsx` — org name, default campus, danger zone.

Gate the whole `admin/` subtree behind an `_admin` layout that checks `membership.role !== VIEWER`. Non-privileged users see a friendly "request access" screen.

Shared UI:

- `RoleBadge`, `OrgSwitcher` in the top bar.
- Reuse shadcn `Table`, `Dialog`, `Form`; add a `<FileDropzone />` component.

## 5. Testing & CI

- Unit: import parser (happy path, malformed rows, mixed sheet), role guard matrix.
- E2E: full flow — signup → create org → upload grids.xlsx → edit one row → viewer cannot edit.
- Extend `.github/workflows/backend-ci.yml` with the new suites; add a `frontend-ci.yml` running `tsgo` + `vitest`.

## Technical Details

- Excel parsing: `exceljs` (streamed to handle 10k+ rows), `zod` schemas per import kind, transactional upsert in batches of 500.
- File uploads: NestJS `FileInterceptor` with 10 MB cap; store originals in S3-compatible bucket (`MinIO` in docker-compose) keyed `imports/{orgId}/{jobId}.xlsx` for re-processing.
- JWT claim shape: `{ sub, email, orgId, membershipRole, platformRole }`; org switch = re-issue token.
- Prisma middleware auto-injects `where: { orgId }` on all tenant models; bypassed only for SUPERADMIN routes.
- Rate limits on `/imports/*` (5/min per org) via `@nestjs/throttler`.
- Frontend uses TanStack Query with `['org', orgId, ...]` keys; org switch triggers `queryClient.clear()`.

## Rollout Order

1. Schema migration + org/membership + JWT changes (backend compiles, no UI yet).
2. CRUD endpoints + audit logging.
3. Excel import module + templates.
4. Admin UI (dashboard → members → imports → grids → buildings/features).
5. Tests + CI wiring.

## Out of Scope (ask before adding)

Billing/Stripe, per-seat pricing, SSO/SAML, white-label theming, public API keys, webhook subscriptions.
