CREATE INDEX IF NOT EXISTS grids_campus_row_col_idx ON public.grids ("campusId", row, col);
CREATE INDEX IF NOT EXISTS grids_org_idx ON public.grids ("orgId");
CREATE INDEX IF NOT EXISTS grids_campus_labelled_idx ON public.grids ("campusId") WHERE label IS NOT NULL OR notes IS NOT NULL;
ALTER ROLE authenticated SET statement_timeout = '60s';
NOTIFY pgrst, 'reload config';