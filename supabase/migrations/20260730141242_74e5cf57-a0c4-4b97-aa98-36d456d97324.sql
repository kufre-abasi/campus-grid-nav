REVOKE EXECUTE ON FUNCTION public.has_org_role(UUID, public.org_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.shares_org(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_org_role(UUID, public.org_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.shares_org(UUID) TO authenticated, service_role;