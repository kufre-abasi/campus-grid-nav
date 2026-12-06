<!-- 
Here is the updated **Cursor-only recording script** with the exact file paths, search queries, commands, and actions from the `campus-grid-nav` repository, while maintaining the original structure and narration.

---

# **Project Dawn — Detailed Cursor-only recording script**

Manual workflow  
Cursor only

## **Phase 1 — Open and establish the baseline**

### **Step 1. Open the repository**

**ACTION**

1. Launch Cursor.
2. Select **File → Open Folder**.
3. Open `campus-grid-nav`.
4. Expand the root directory in Explorer.
5. Expand `backend`, `backend/prisma`, and `.github/workflows`.

**SAY**

"I'm starting inside the existing Campus Grid Navigator repository. This is a brownfield project, so my first responsibility is to understand the existing implementation before changing it.

"I'm keeping the investigation inside Cursor. I'll use the Explorer to navigate the project, the integrated terminal to reproduce issues and run tests, and the editor to inspect and modify the existing files.

"The task is focused on the reliability of the spatial data pipeline. I want to understand how the backend handles coordinates, how it represents geographic features, how those features are stored in PostgreSQL, and how the existing CI workflow validates the application.

"I'm going to establish the current state first. That gives me a baseline and prevents me from making changes that are unnecessary or incompatible with the existing architecture."

### **Step 2. Inspect the backend package configuration**

**FILE:** `backend/package.json`

**ACTION**

Open `backend/package.json`. Examine:
- `dependencies`: `@prisma/client` (`^5.20.0`), `@nestjs/common` (`^10.4.0`), `class-validator` (`^0.14.1`), `zod` (`^3.23.8`)
- `devDependencies`: `prisma` (`^5.20.0`), `jest` (`^29.7.0`), `ts-jest` (`^29.2.5`)
- `scripts`: `build`, `lint`, `test`, `test:e2e`, `prisma:generate`, `prisma:migrate`, `prisma:deploy`, `seed`

**SAY**

"I'm starting with the backend package configuration because it tells me which tools the project currently uses.

"I can see that this backend uses NestJS and Prisma. Prisma is responsible for providing the application's database access layer, while NestJS provides the backend application structure.

"I'm particularly interested in the Prisma CLI and client versions. Both `prisma` and `@prisma/client` are on `^5.20.0`. These versions need to be compatible with the schema configuration and database features used by the application.

"I'm also checking the available scripts. I want to use the existing commands for building, linting, testing, running end-to-end tests, and managing migrations instead of introducing duplicate commands.

"Before changing any dependencies, I need to understand what is already installed and whether the current versions are sufficient for the work."

**Important inspection:** Note that `@prisma/client` and `prisma` are both `^5.20.0`. Do not upgrade either package yet.

### **Step 3. Inspect the Prisma schema**

**FILE:** `backend/prisma/schema.prisma`

**ACTION**

Read `backend/prisma/schema.prisma`. Pay particular attention to lines 3–11:

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [postgis]
}
```

Also inspect the `Campus`, `Grid`, `Building`, `Feature`, and `Route` models (`centerLat`/`centerLng`, `lat`/`lng`, and `geojson: Json`).

**SAY**

"I'm now examining the Prisma schema, which describes how the backend represents its database models.

"The first section defines the Prisma Client generator. The second section defines the PostgreSQL datasource and its configuration.

"I'm paying particular attention to the PostGIS extension declaration. PostGIS adds spatial functionality to PostgreSQL, allowing the database to work with geographic objects and perform spatial operations.

"I'm also examining the models that represent campus locations, grid information, buildings, and geographic features.

"One thing I notice is that the application uses numeric `Float` coordinate fields in `Campus`, `Grid`, `Building`, and `Route`, and `Json` storage for `Feature.geojson`. These representations need to be handled consistently.

"I'll investigate how they are used by the application before deciding whether the data model itself needs to change."

### **Step 4. Inspect the existing CI workflow**

**FILE:** `.github/workflows/backend-ci.yml`

**ACTION**

Read `.github/workflows/backend-ci.yml` from beginning to end.

Identify:
- Workflow triggers (`push` and `pull_request` on `backend/**` and `.github/workflows/backend-ci.yml`)
- Node version (`20`)
- PostgreSQL/PostGIS service (`postgis/postgis:16-3.4`)
- Redis service (`redis:7-alpine`)
- Environment variables (`DATABASE_URL`, `REDIS_URL`, `JWT_*`, `GOOGLE_*`)
- Steps: `npm ci`, `npx prisma generate`, `npm run lint --if-present`, `npm test`, `npm run test:e2e`, `npm run build`

**SAY**

"I'm now inspecting the automated backend workflow.

"This is important because the problem was initially reported through CI, and I need to understand exactly how the automated environment reproduces the backend development environment.

"The workflow already provisions PostgreSQL with PostGIS and Redis. That means the application has access to the services it needs during its automated checks.

"I'm examining the order of the steps because the order matters. Dependencies must be installed before Prisma Client can be generated, and the database must be available before integration tests can run.

"I'm also identifying which checks already exist and which additional spatial checks need to be introduced."

---

## **Phase 2 — Reproduce and diagnose the existing failure**

### **Step 5. Open the integrated terminal**

**ACTION**

In Cursor, select **Terminal → New Terminal**.

```bash
cd backend
```

**SAY**

"I'm opening the integrated terminal so I can reproduce the problem from the same repository I'm inspecting.

"I'm moving into the backend directory because the backend has its own package configuration and lockfile. I want to run the commands from the correct working directory."

### **Step 6. Install the exact dependencies**

**COMMAND**

```bash
npm ci
```

**SAY**

"I'm installing the exact dependencies recorded in the backend lockfile.

"I'm using `npm ci` because it provides a reproducible installation and is appropriate for a CI-style verification process.

"This gives me a consistent starting point before investigating the Prisma error."

Wait for completion.

### **Step 7. Check the Prisma version**

**COMMAND**

```bash
npx prisma -v
```

**SAY**

"I'm checking the actual Prisma CLI and client versions installed in this environment.

"This matters because Prisma has specific rules for supporting PostgreSQL extensions, and I need to verify which version is being used before deciding whether a configuration change or dependency upgrade is necessary."

Wait for completion.

### **Step 8. Validate the schema**

**COMMAND**

```bash
npx prisma validate
```

**SAY**

"I'm now validating the schema independently of the application tests.

"This helps isolate configuration errors before they become mixed with application errors. If Prisma rejects the schema, I can focus on the schema and generator configuration rather than debugging unrelated application code."

Wait for completion.

### **Step 9. Generate Prisma Client**

**COMMAND**

```bash
npx prisma generate
```

**SAY**

"I'm reproducing the Prisma Client generation step from the existing CI workflow.

"Prisma Client is generated from the schema and is used by the backend to communicate with the database. If this step fails, subsequent build and test steps may also be blocked."

If `P1012` appears:

**SAY**

"The failure has been reproduced. Prisma reports error P1012 and identifies the `extensions` property in the PostgreSQL datasource.

"The important detail is that the project declares the PostGIS extension in the datasource, but the Prisma generator has not enabled the `postgresqlExtensions` preview feature.

"This is a schema configuration problem rather than evidence that the PostGIS service itself failed to start.

"I'm going to correct the configuration first and then repeat the same validation and generation operations to verify that the original failure is resolved."

---

# **Phase 3 — Fix the Prisma configuration and dependency compatibility**

### **Step 10. Edit the Prisma generator**

**FILE:** `backend/prisma/schema.prisma`

**ACTION**

Locate lines 3–5:

```prisma
generator client {
  provider = "prisma-client-js"
}
```

Change it to:

```prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"]
}
```

**SAY**

"I'm now correcting the Prisma generator configuration.

"The datasource already declares the PostgreSQL extension, but the generator needs to know that this extension functionality is enabled.

"I'm adding `postgresqlExtensions` to the generator's preview features.

"I'm deliberately preserving the existing Prisma provider and the current dependency versions. The error indicates a missing configuration feature, so changing the entire ORM version would be a wider intervention than necessary.

"This is an example of making a targeted correction based on a reproduced error rather than upgrading dependencies simply because a newer version exists."

### **Step 11. Format the schema**

**COMMAND**

```bash
npx prisma format
```

**SAY**

"I'm formatting the schema to ensure that the configuration follows Prisma's expected structure.

"This also makes the file easier to review and helps me identify any formatting or schema inconsistencies introduced by the edit."

Wait for completion.

### **Step 12. Validate again**

**COMMAND**

```bash
npx prisma validate
```

**SAY**

"I'm repeating the validation command that failed earlier.

"I want to verify that the exact configuration problem has been resolved before moving on to the rest of the implementation.

"If validation succeeds, that confirms Prisma now accepts the PostgreSQL extension configuration."

Wait for completion.

### **Step 13. Generate the client again**

**COMMAND**

```bash
npx prisma generate
```

**SAY**

"I'm repeating client generation using the corrected schema.

"This is important because schema validation and client generation are separate operations. I want to confirm that the client can actually be generated successfully, not just that the schema passes validation."

Wait for completion.

### **Dependency upgrade decision**

**ACTION**

Return to `backend/package.json` and inspect `"@prisma/client": "^5.20.0"` and `"prisma": "^5.20.0"`.

**SAY**

"I'm now reviewing whether any dependency upgrade is actually required.

"The current Prisma version is important because the solution must remain compatible with the existing schema and PostgreSQL extension configuration.

"I'm not going to upgrade Prisma simply to make the change look more substantial. An upgrade can introduce breaking changes, alter generated client behaviour, and require additional migration or schema work.

"Since the reproduced failure is addressed by enabling the required preview feature, I will retain the existing compatible Prisma version unless further testing demonstrates a specific limitation."

---

# **Phase 4 — Trace and improve the spatial data pipeline**

### **Step 14. Search for all GeoJSON handling**

**ACTION**

1. Open Cursor Search with `Cmd + Shift + F` (or `Ctrl + Shift + F`).
2. Search for `geojson` inside `backend/src`.
3. Open the key results:
   - `backend/src/features/features.controller.ts` (`@IsObject() geojson!: Record<string, unknown>`)
   - `backend/src/imports/imports.service.ts` (`wktToGeoJSON(wkt)`)
   - `backend/src/campus/campus.controller.ts` (`geometry: { type: 'Point', coordinates: [g.centerLng, g.centerLat] }`)

**SAY**

"I'm now tracing how geographic feature data moves through the backend.

"I'm starting with GeoJSON because it is the structured representation used to describe geographic features.

"I want to identify where this data first enters the application, which service processes it, and how it is ultimately persisted.

"I'm also looking for existing validation logic. If the application already has a validation layer, I want to extend it rather than introduce another independent validation mechanism.

"The main concern is that valid JSON does not automatically mean valid geographic information. I need to establish whether the application checks the geometry type, coordinate structure, and validity before storage."

### **Step 15. Search for coordinate fields**

**ACTION**

Search in `backend/src` for `latitude`, `longitude`, `centerLat`, and `centerLng` (or run `grep -rn -iE "latitude|longitude|lat|lng|geojson|geometry|postgis|st_|coordinates|distance|within|intersects" src prisma` in the terminal).

Inspect:
- `backend/src/buildings/buildings.controller.ts` (`@IsLatitude() lat`, `@IsLongitude() lng`)
- `backend/src/campus/campus.controller.ts` (`@IsLatitude() centerLat`, `@IsLongitude() centerLng`)
- `backend/src/grids/grids.controller.ts` (`@IsLatitude() centerLat`, `@IsLongitude() centerLng`)
- `backend/src/imports/parser.ts` (`zod` schemas for `GRIDS`, `BUILDINGS`, `FEATURES`)
- `backend/src/geocoding/geocoding.controller.ts` (reverse geocoding math)

**SAY**

"I'm now tracing the coordinate fields through the application.

"I'm checking whether coordinates enter through request DTOs, whether they are validated in services, and how they are written to the database.

"I'm paying particular attention to the distinction between latitude and longitude.

"For geographic coordinates, latitude describes the north-south position and longitude describes the east-west position. GeoJSON uses longitude first and latitude second.

"That means the application must be explicit when converting between separate latitude and longitude properties and a GeoJSON coordinate array."

### **Step 16. Search for spatial SQL and PostGIS operations**

**ACTION**

Search in `backend/src` for `ST_IsValid`, `ST_SRID`, `ST_Contains`, `ST_Covers`, `ST_Transform`, and `$queryRaw`.

**SAY**

"I'm now examining the spatial database operations used by the backend.

"I'm checking whether PostGIS functions are already used and whether the application performs spatial queries through Prisma's raw SQL interface.

"If the current application has no explicit geometry validation or spatial query tests, that becomes an important gap to address."

### **Step 17. Inspect database migrations**

**ACTION**

Expand `backend/prisma/migrations`:
- `0001_init/migration.sql`
- `0002_saas/migration.sql`
- `0003_grid_versioning/migration.sql`

Inspect `backend/prisma/migrations/0001_init/migration.sql` lines 6–13, which contain commented-out PostGIS `ALTER TABLE` and `UPDATE` statements.

**SAY**

"I'm checking the existing migrations to understand the actual PostgreSQL structure.

"This is important because the Prisma schema does not necessarily expose every database-specific feature in the same way that PostgreSQL does.

"I'm checking whether PostGIS is enabled through migrations, whether native geometry columns already exist, and whether spatial indexes have been created.

"I don't want to introduce duplicate columns or unnecessary migrations. The database structure must remain consistent with the existing application."

---

# **Phase 5 — Implement the spatial data contract**

### **Step 18. Create the shared validation module**

**ACTION**

Create `backend/src/common/validation/coordinates.ts` alongside the existing `backend/src/common/` helpers.

### **Step 19. Add coordinate validation**

**FILE:** `backend/src/common/validation/coordinates.ts`

**ACTION**

Implement `validateCoordinates(longitude: number, latitude: number): void` to enforce:
- `Number.isFinite(longitude)` and `Number.isFinite(latitude)`
- `longitude >= -180 && longitude <= 180`
- `latitude >= -90 && latitude <= 90`

**SAY**

"I'm implementing explicit coordinate validation now.

"I'm checking that both coordinate values are present and numeric before they are accepted.

"I'm also checking the geographic ranges. Longitude must be between negative 180 and positive 180 degrees, while latitude must be between negative 90 and positive 90 degrees.

"These checks prevent invalid values from entering the spatial pipeline."

### **Step 20. Add GeoJSON structure validation**

**FILE:** `backend/src/common/validation/coordinates.ts`

**ACTION**

Implement `validateGeoJson(geojson: unknown): void` to validate:
- Object structure with `type` and `coordinates` array
- `Point` (`[lng, lat]`)
- `LineString` (at least 2 positions)
- `Polygon` (at least 4 positions per ring, closed linear ring where first and last coordinates match)
- All coordinate values validated via `validateCoordinates`

**SAY**

"I'm now strengthening GeoJSON validation.

"I'm checking that the incoming value has the structure expected by the application.

"A point, line, and polygon do not have identical coordinate structures, so validation needs to account for the supported geometry types.

"The objective is to prevent malformed geographic information from reaching the database simply because it happens to be valid JSON."

### **Step 21. Make serialization consistent**

**ACTION**

Verify `backend/src/campus/campus.controller.ts` line 104 and `backend/src/imports/imports.service.ts` (`wktToGeoJSON`) use `[lng, lat]` ordering.

### **Step 22. Decide whether native geometry columns are required**

**ACTION**

Keep the existing `Float` and `Json` representation in `backend/prisma/schema.prisma` rather than adding a speculative migration.

**SAY**

"I'm now making a database design decision.

"PostGIS supports native geometry columns, but that does not automatically mean every application needs to replace its existing coordinate and JSON fields.

"I'm basing this decision on the actual query patterns and database structure rather than adding new columns simply because PostGIS is available."

---

# **Phase 6 — Add regression tests**

### **Step 23. Inspect the existing test structure**

**ACTION**

Inspect `backend/test/` (`health.e2e-spec.ts`, `routing.e2e-spec.ts`, `jest-e2e.json`) and `backend/src/imports/parser.spec.ts`.

### **Step 24 & Step 25. Add coordinate and GeoJSON unit tests**

**FILE:** `backend/src/common/validation/coordinates.spec.ts`

**ACTION**

Create `backend/src/common/validation/coordinates.spec.ts` testing:
- Valid `(7.85, 5.03)` accepted
- Longitude `200` rejected
- Latitude `100` rejected
- `Number.NaN` and `Number.POSITIVE_INFINITY` rejected
- Valid GeoJSON `Point` accepted
- Empty `Point` coordinates and unclosed `Polygon` ring rejected

### **Step 26 & Step 27. Add real PostGIS integration tests**

**FILE:** `backend/test/spatial-integrity.e2e-spec.ts`

**ACTION**

Create `backend/test/spatial-integrity.e2e-spec.ts` using `PrismaClient` against the real PostGIS database to test:
- `SELECT extname FROM pg_extension WHERE extname = 'postgis'`
- `ST_IsValid` and `ST_SRID(..., 4326)` on a valid polygon and point
- `ST_IsValid` / `ST_IsValidReason` on a self-intersecting polygon (`[[[0,0],[2,2],[0,2],[2,0],[0,0]]]`)
- `ST_Contains` vs `ST_Covers` for `inside` `(5,5)`, `boundary` `(0,5)`, and `outside` `(15,5)` points

---

# **Phase 7 — Extend CI/CD in Cursor**

### **Step 28–32. Update `.github/workflows/backend-ci.yml`**

**FILE:** `.github/workflows/backend-ci.yml`

**ACTION**

Update the `steps` block (lines 50–57) to:

```yaml
      - run: npm ci
      - run: npx prisma validate
      - run: npx prisma generate
      - run: npm run lint --if-present
      - run: npm test
      - run: npx prisma migrate deploy
      - run: npm run test:e2e
      - run: npm run build
```

---

# **Phase 8 — Add the spatial data contract documentation**

### **Step 33. Create `backend/docs/SPATIAL_DATA_CONTRACT.md`**

**ACTION**

Create `backend/docs/SPATIAL_DATA_CONTRACT.md` documenting:
- Coordinate representation (`Float` lat/lng fields, `[lng, lat]` GeoJSON order)
- CRS (`EPSG:4326` / WGS84)
- GeoJSON requirements (`Point`, `LineString`, `Polygon` ring closure)
- PostGIS validation & boundary semantics (`ST_IsValid`, `ST_Contains` vs `ST_Covers`)
- Regression test commands (`npm test`, `npm run test:e2e`)

---

# **Phase 9 — Final verification and Git review**

### **Step 34. Run all checks**

```bash
cd backend
npx prisma validate
npx prisma generate
npm run lint --if-present
npm test
npm run test:e2e
npm run build
```

### **Step 35. Inspect the Git diff**

```bash
git status
git diff --check
git diff
```

### **Step 36. Commit and push**

```bash
git checkout -b fix/postgis-spatial-integrity
git add .
git commit -m "fix: harden PostGIS spatial data integrity and CI validation"
git push -u origin fix/postgis-spatial-integrity
```

### **Step 37. Verify GitHub Actions**

Open the repository on GitHub → **Actions** → inspect the `backend-ci` run for `fix/postgis-spatial-integrity` and confirm all steps pass.

<!-- Here are the exact files and code added to the repository for **Phase 5 (Steps 18–20)** and **Phase 6 (Steps 24–27)**:

---

### 1. Coordinate & GeoJSON Validation Helper
**File:** [coordinates.ts](file:///Users/kufre-abasibassey/Documents/products/prototype/campus-grid-nav/backend/src/common/validation/coordinates.ts)

```ts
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
```

---

### 2. Coordinate & GeoJSON Unit Tests
**File:** [coordinates.spec.ts](file:///Users/kufre-abasibassey/Documents/products/prototype/campus-grid-nav/backend/src/common/validation/coordinates.spec.ts)

```ts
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
```

---

### 3. PostGIS Integration E2E Tests
**File:** [spatial-integrity.e2e-spec.ts](file:///Users/kufre-abasibassey/Documents/products/prototype/campus-grid-nav/backend/test/spatial-integrity.e2e-spec.ts)

```ts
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
``` --> -->