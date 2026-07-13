-- Multi-tenant SaaS migration: organizations, memberships, invites, import jobs.
-- Adds orgId to Campus, Grid, Building, Feature and audit/route tables.

-- 1. Extend enums
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPERADMIN';

DO $$ BEGIN
  CREATE TYPE "OrgRole" AS ENUM ('VIEWER','EDITOR','ADMIN','OWNER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ImportKind" AS ENUM ('GRIDS','BUILDINGS','FEATURES');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ImportStatus" AS ENUM ('PENDING','RUNNING','COMPLETED','FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Organization + Membership + Invite
CREATE TABLE "Organization" (
  "id"        TEXT PRIMARY KEY,
  "name"      TEXT NOT NULL,
  "slug"      TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "Membership" (
  "id"        TEXT PRIMARY KEY,
  "orgId"     TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "userId"    TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "role"      "OrgRole" NOT NULL DEFAULT 'VIEWER',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("orgId","userId")
);
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");

CREATE TABLE "OrgInvite" (
  "id"          TEXT PRIMARY KEY,
  "orgId"       TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "email"       TEXT NOT NULL,
  "role"        "OrgRole" NOT NULL DEFAULT 'VIEWER',
  "token"       TEXT NOT NULL UNIQUE,
  "invitedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "expiresAt"   TIMESTAMP(3) NOT NULL,
  "acceptedAt"  TIMESTAMP(3),
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "OrgInvite_orgId_email_idx" ON "OrgInvite"("orgId","email");

-- 3. Seed a default "Personal" org and migrate existing rows onto it
INSERT INTO "Organization"("id","name","slug","updatedAt")
VALUES ('org_default','Default','default',NOW())
ON CONFLICT DO NOTHING;

-- 4. Add orgId columns (nullable first, backfill, then NOT NULL)
ALTER TABLE "Campus"    ADD COLUMN IF NOT EXISTS "orgId" TEXT;
ALTER TABLE "Grid"      ADD COLUMN IF NOT EXISTS "orgId" TEXT;
ALTER TABLE "Grid"      ADD COLUMN IF NOT EXISTS "label" TEXT;
ALTER TABLE "Grid"      ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "Grid"      ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Grid"      ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Building"  ADD COLUMN IF NOT EXISTS "orgId" TEXT;
ALTER TABLE "Building"  ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "Feature"   ADD COLUMN IF NOT EXISTS "orgId" TEXT;
ALTER TABLE "Route"     ADD COLUMN IF NOT EXISTS "orgId" TEXT;
ALTER TABLE "AuditLog"  ADD COLUMN IF NOT EXISTS "orgId" TEXT;

UPDATE "Campus"   SET "orgId"='org_default' WHERE "orgId" IS NULL;
UPDATE "Grid"     SET "orgId"='org_default' WHERE "orgId" IS NULL;
UPDATE "Building" SET "orgId"='org_default' WHERE "orgId" IS NULL;
UPDATE "Feature"  SET "orgId"='org_default' WHERE "orgId" IS NULL;

ALTER TABLE "Campus"   ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "Grid"     ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "Building" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "Feature"  ALTER COLUMN "orgId" SET NOT NULL;

ALTER TABLE "Campus"   ADD CONSTRAINT "Campus_orgId_fkey"   FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE;
ALTER TABLE "Grid"     ADD CONSTRAINT "Grid_orgId_fkey"     FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE;
ALTER TABLE "Building" ADD CONSTRAINT "Building_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE;
ALTER TABLE "Feature"  ADD CONSTRAINT "Feature_orgId_fkey"  FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS "Campus_orgId_idx"   ON "Campus"("orgId");
CREATE INDEX IF NOT EXISTS "Grid_orgId_idx"     ON "Grid"("orgId");
CREATE INDEX IF NOT EXISTS "Building_orgId_idx" ON "Building"("orgId");
CREATE INDEX IF NOT EXISTS "Feature_orgId_idx"  ON "Feature"("orgId");
CREATE INDEX IF NOT EXISTS "Route_orgId_idx"    ON "Route"("orgId");
CREATE INDEX IF NOT EXISTS "AuditLog_orgId_ts_idx" ON "AuditLog"("orgId","ts");

-- 5. Grid uniqueness on (campusId, row, col)
DO $$ BEGIN
  ALTER TABLE "Grid" ADD CONSTRAINT "Grid_campusId_row_col_key" UNIQUE ("campusId","row","col");
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

-- 6. ImportJob
CREATE TABLE "ImportJob" (
  "id"           TEXT PRIMARY KEY,
  "orgId"        TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "createdById"  TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "kind"         "ImportKind" NOT NULL,
  "campusId"     TEXT,
  "status"       "ImportStatus" NOT NULL DEFAULT 'PENDING',
  "filename"     TEXT,
  "totalRows"    INTEGER NOT NULL DEFAULT 0,
  "createdCount" INTEGER NOT NULL DEFAULT 0,
  "updatedCount" INTEGER NOT NULL DEFAULT 0,
  "skippedCount" INTEGER NOT NULL DEFAULT 0,
  "errorCount"   INTEGER NOT NULL DEFAULT 0,
  "errors"       JSONB,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt"   TIMESTAMP(3)
);
CREATE INDEX "ImportJob_orgId_createdAt_idx" ON "ImportJob"("orgId","createdAt");
