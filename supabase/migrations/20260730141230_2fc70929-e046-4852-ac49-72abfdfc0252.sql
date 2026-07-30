CREATE TYPE public.org_role AS ENUM ('VIEWER','EDITOR','ADMIN','OWNER');

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  "displayName" TEXT,
  "avatarUrl" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "userId" UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.org_role NOT NULL DEFAULT 'VIEWER',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("orgId","userId")
);

CREATE TABLE public.org_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role public.org_role NOT NULL DEFAULT 'VIEWER',
  token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16),'hex'),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "acceptedAt" TIMESTAMPTZ
);

CREATE TABLE public.campuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  "centerLat" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "centerLng" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.grids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "campusId" UUID NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  geocode TEXT NOT NULL,
  "row" INTEGER NOT NULL DEFAULT 0,
  col INTEGER NOT NULL DEFAULT 0,
  "centerLat" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "centerLng" DOUBLE PRECISION NOT NULL DEFAULT 0,
  label TEXT,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("campusId", geocode)
);

CREATE TABLE public.buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "campusId" UUID NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  lat DOUBLE PRECISION NOT NULL DEFAULT 0,
  lng DOUBLE PRECISION NOT NULL DEFAULT 0,
  geocode TEXT,
  description TEXT,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "campusId" UUID NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'POINT',
  category TEXT NOT NULL DEFAULT 'general',
  geojson JSONB NOT NULL,
  "createdBy" UUID,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT features_type_check CHECK (type IN ('POINT','LINE','POLYGON'))
);

CREATE TABLE public.import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "campusId" UUID REFERENCES public.campuses(id) ON DELETE SET NULL,
  "userId" UUID,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  filename TEXT,
  "totalRows" INTEGER NOT NULL DEFAULT 0,
  "createdCount" INTEGER NOT NULL DEFAULT 0,
  "updatedCount" INTEGER NOT NULL DEFAULT 0,
  "errorCount" INTEGER NOT NULL DEFAULT 0,
  errors JSONB,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "userId" UUID,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  "entityId" TEXT,
  diff JSONB,
  ts TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ON public.memberships ("userId");
CREATE INDEX ON public.grids ("campusId");
CREATE INDEX ON public.buildings ("campusId");
CREATE INDEX ON public.features ("campusId");
CREATE INDEX ON public.audit_logs ("orgId", ts DESC);

CREATE OR REPLACE FUNCTION public.has_org_role(_org UUID, _min public.org_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m."orgId" = _org AND m."userId" = auth.uid() AND m.role >= _min
  )
$$;

CREATE OR REPLACE FUNCTION public.shares_org(_user UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships a
    JOIN public.memberships b ON a."orgId" = b."orgId"
    WHERE a."userId" = auth.uid() AND b."userId" = _user
  )
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.organizations, public.memberships, public.org_invites, public.campuses, public.grids, public.buildings, public.features, public.import_jobs, public.audit_logs TO authenticated;
GRANT ALL ON public.profiles, public.organizations, public.memberships, public.org_invites, public.campuses, public.grids, public.buildings, public.features, public.import_jobs, public.audit_logs TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.features ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_select" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.shares_org(id));
CREATE POLICY "profiles_upsert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "orgs_select" ON public.organizations FOR SELECT TO authenticated USING (public.has_org_role(id,'VIEWER'));
CREATE POLICY "orgs_update" ON public.organizations FOR UPDATE TO authenticated USING (public.has_org_role(id,'ADMIN')) WITH CHECK (public.has_org_role(id,'ADMIN'));

CREATE POLICY "memberships_select_self" ON public.memberships FOR SELECT TO authenticated USING ("userId" = auth.uid() OR public.has_org_role("orgId",'VIEWER'));
CREATE POLICY "memberships_admin_write" ON public.memberships FOR ALL TO authenticated USING (public.has_org_role("orgId",'ADMIN')) WITH CHECK (public.has_org_role("orgId",'ADMIN'));

CREATE POLICY "invites_admin" ON public.org_invites FOR ALL TO authenticated USING (public.has_org_role("orgId",'ADMIN')) WITH CHECK (public.has_org_role("orgId",'ADMIN'));

CREATE POLICY "campuses_read" ON public.campuses FOR SELECT TO authenticated USING (public.has_org_role("orgId",'VIEWER'));
CREATE POLICY "campuses_write" ON public.campuses FOR ALL TO authenticated USING (public.has_org_role("orgId",'EDITOR')) WITH CHECK (public.has_org_role("orgId",'EDITOR'));

CREATE POLICY "grids_read" ON public.grids FOR SELECT TO authenticated USING (public.has_org_role("orgId",'VIEWER'));
CREATE POLICY "grids_write" ON public.grids FOR ALL TO authenticated USING (public.has_org_role("orgId",'EDITOR')) WITH CHECK (public.has_org_role("orgId",'EDITOR'));

CREATE POLICY "buildings_read" ON public.buildings FOR SELECT TO authenticated USING (public.has_org_role("orgId",'VIEWER'));
CREATE POLICY "buildings_write" ON public.buildings FOR ALL TO authenticated USING (public.has_org_role("orgId",'EDITOR')) WITH CHECK (public.has_org_role("orgId",'EDITOR'));

CREATE POLICY "features_read" ON public.features FOR SELECT TO authenticated USING (public.has_org_role("orgId",'VIEWER'));
CREATE POLICY "features_write" ON public.features FOR ALL TO authenticated USING (public.has_org_role("orgId",'EDITOR')) WITH CHECK (public.has_org_role("orgId",'EDITOR'));

CREATE POLICY "imports_read" ON public.import_jobs FOR SELECT TO authenticated USING (public.has_org_role("orgId",'VIEWER'));
CREATE POLICY "imports_write" ON public.import_jobs FOR ALL TO authenticated USING (public.has_org_role("orgId",'EDITOR')) WITH CHECK (public.has_org_role("orgId",'EDITOR'));

CREATE POLICY "audit_read" ON public.audit_logs FOR SELECT TO authenticated USING (public.has_org_role("orgId",'ADMIN'));
CREATE POLICY "audit_insert" ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (public.has_org_role("orgId",'VIEWER'));