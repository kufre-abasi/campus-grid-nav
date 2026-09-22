-- Offices / rooms captured inside buildings, searchable by end users.
CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "campusId" uuid NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  "buildingId" uuid REFERENCES public.buildings(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  floor text,
  category text NOT NULL DEFAULT 'office',
  faculty text,
  department text,
  capacity integer,
  attributes jsonb,
  geocode text,
  lat double precision,
  lng double precision,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX rooms_campus_idx ON public.rooms("campusId");
CREATE INDEX rooms_building_idx ON public.rooms("buildingId");
CREATE INDEX rooms_geocode_idx ON public.rooms("campusId", geocode);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rooms TO authenticated;
GRANT ALL ON public.rooms TO service_role;
GRANT SELECT (id, "campusId", "buildingId", name, code, floor, category, faculty, department, capacity, geocode, lat, lng) ON public.rooms TO anon;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;

CREATE POLICY rooms_public_read ON public.rooms
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.campuses c WHERE c.id = rooms."campusId" AND c.published));

CREATE POLICY rooms_read ON public.rooms
  FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'VIEWER'::org_role));

CREATE POLICY rooms_write ON public.rooms
  FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'EDITOR'::org_role))
  WITH CHECK (private.has_org_role("orgId", 'EDITOR'::org_role));

-- Stable external identifier used by uploaded survey sheets (e.g. ADMIN1, ENG_1).
ALTER TABLE public.buildings ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.buildings ADD COLUMN IF NOT EXISTS faculty text;
CREATE INDEX IF NOT EXISTS buildings_code_idx ON public.buildings("campusId", code);