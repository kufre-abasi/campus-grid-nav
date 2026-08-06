ALTER TABLE public.campuses
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "updatedAt" timestamptz NOT NULL DEFAULT now();

DELETE FROM public.grids a
USING public.grids b
WHERE a.ctid < b.ctid AND a."campusId" = b."campusId" AND a.geocode = b.geocode;

CREATE UNIQUE INDEX IF NOT EXISTS grids_campus_geocode_key
  ON public.grids ("campusId", geocode);