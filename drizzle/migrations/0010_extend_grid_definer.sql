-- The caller's EDITOR role is verified at the top of the function; running as
-- definer skips per-row RLS checks that made 100k+ cell renumbering time out.
ALTER FUNCTION public.extend_campus_grid(uuid, integer, integer, jsonb) SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.extend_campus_grid(uuid, integer, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extend_campus_grid(uuid, integer, integer, jsonb) TO authenticated;