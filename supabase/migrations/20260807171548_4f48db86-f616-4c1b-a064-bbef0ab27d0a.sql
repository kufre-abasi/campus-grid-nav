-- 1) Column-level restriction: internal grid notes must not be readable by anonymous visitors
REVOKE SELECT ON public.grids FROM anon;
GRANT SELECT (id, "orgId", "campusId", geocode, "row", "col", "centerLat", "centerLng", label, version, "updatedAt") ON public.grids TO anon;

-- 2) Harden shared-org profile visibility check
CREATE OR REPLACE FUNCTION private.shares_org(_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND _user IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.memberships a
       JOIN public.memberships b ON a."orgId" = b."orgId"
       WHERE a."userId" = auth.uid()
         AND b."userId" = _user
     )
$function$;

REVOKE ALL ON FUNCTION private.shares_org(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.shares_org(uuid) TO authenticated;
