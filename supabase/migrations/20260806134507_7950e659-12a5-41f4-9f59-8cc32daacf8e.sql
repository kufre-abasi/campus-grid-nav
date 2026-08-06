ALTER TABLE public.campuses REPLICA IDENTITY FULL;
ALTER TABLE public.grids REPLICA IDENTITY FULL;
ALTER TABLE public.buildings REPLICA IDENTITY FULL;
ALTER TABLE public.features REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.campuses; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.grids; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.buildings; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.features; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;