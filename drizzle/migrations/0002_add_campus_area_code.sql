ALTER TABLE public.campuses ADD COLUMN IF NOT EXISTS code text;
COMMENT ON COLUMN public.campuses.code IS 'Study-area code used as the grid geocode prefix, e.g. UNIUYO-MC';
GRANT SELECT (code) ON public.campuses TO anon;