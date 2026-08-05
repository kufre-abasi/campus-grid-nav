ALTER TABLE public.campuses
  ADD COLUMN IF NOT EXISTS published boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "publishedAt" timestamptz;

ALTER TABLE public.buildings ADD COLUMN IF NOT EXISTS "campusGeocode" text;
ALTER TABLE public.features ADD COLUMN IF NOT EXISTS geocode text;

GRANT SELECT ON public.campuses TO anon;
GRANT SELECT ON public.grids TO anon;
GRANT SELECT ON public.buildings TO anon;
GRANT SELECT ON public.features TO anon;

DROP POLICY IF EXISTS campuses_public_read ON public.campuses;
CREATE POLICY campuses_public_read ON public.campuses
  FOR SELECT TO anon, authenticated
  USING (published = true);

DROP POLICY IF EXISTS grids_public_read ON public.grids;
CREATE POLICY grids_public_read ON public.grids
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.campuses c WHERE c.id = grids."campusId" AND c.published));

DROP POLICY IF EXISTS buildings_public_read ON public.buildings;
CREATE POLICY buildings_public_read ON public.buildings
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.campuses c WHERE c.id = buildings."campusId" AND c.published));

DROP POLICY IF EXISTS features_public_read ON public.features;
CREATE POLICY features_public_read ON public.features
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.campuses c WHERE c.id = features."campusId" AND c.published));