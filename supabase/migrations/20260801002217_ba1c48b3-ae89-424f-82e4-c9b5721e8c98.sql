CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_org_role(_org uuid, _min public.org_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m."orgId" = _org AND m."userId" = auth.uid() AND m.role >= _min
  )
$$;

CREATE OR REPLACE FUNCTION private.shares_org(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships a
    JOIN public.memberships b ON a."orgId" = b."orgId"
    WHERE a."userId" = auth.uid() AND b."userId" = _user
  )
$$;

REVOKE ALL ON FUNCTION private.has_org_role(uuid, public.org_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.shares_org(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_org_role(uuid, public.org_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.shares_org(uuid) TO authenticated, service_role;

DROP POLICY profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING ((id = auth.uid()) OR private.shares_org(id));

DROP POLICY orgs_select ON public.organizations;
CREATE POLICY orgs_select ON public.organizations FOR SELECT TO authenticated
  USING (private.has_org_role(id, 'VIEWER'));
DROP POLICY orgs_update ON public.organizations;
CREATE POLICY orgs_update ON public.organizations FOR UPDATE TO authenticated
  USING (private.has_org_role(id, 'ADMIN')) WITH CHECK (private.has_org_role(id, 'ADMIN'));

DROP POLICY memberships_select_self ON public.memberships;
CREATE POLICY memberships_select_self ON public.memberships FOR SELECT TO authenticated
  USING (("userId" = auth.uid()) OR private.has_org_role("orgId", 'VIEWER'));
DROP POLICY memberships_admin_write ON public.memberships;
CREATE POLICY memberships_admin_write ON public.memberships FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'ADMIN')) WITH CHECK (private.has_org_role("orgId", 'ADMIN'));

DROP POLICY invites_admin ON public.org_invites;
CREATE POLICY invites_admin ON public.org_invites FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'ADMIN')) WITH CHECK (private.has_org_role("orgId", 'ADMIN'));

DROP POLICY campuses_read ON public.campuses;
CREATE POLICY campuses_read ON public.campuses FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'VIEWER'));
DROP POLICY campuses_write ON public.campuses;
CREATE POLICY campuses_write ON public.campuses FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'EDITOR')) WITH CHECK (private.has_org_role("orgId", 'EDITOR'));

DROP POLICY grids_read ON public.grids;
CREATE POLICY grids_read ON public.grids FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'VIEWER'));
DROP POLICY grids_write ON public.grids;
CREATE POLICY grids_write ON public.grids FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'EDITOR')) WITH CHECK (private.has_org_role("orgId", 'EDITOR'));

DROP POLICY buildings_read ON public.buildings;
CREATE POLICY buildings_read ON public.buildings FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'VIEWER'));
DROP POLICY buildings_write ON public.buildings;
CREATE POLICY buildings_write ON public.buildings FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'EDITOR')) WITH CHECK (private.has_org_role("orgId", 'EDITOR'));

DROP POLICY features_read ON public.features;
CREATE POLICY features_read ON public.features FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'VIEWER'));
DROP POLICY features_write ON public.features;
CREATE POLICY features_write ON public.features FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'EDITOR')) WITH CHECK (private.has_org_role("orgId", 'EDITOR'));

DROP POLICY imports_read ON public.import_jobs;
CREATE POLICY imports_read ON public.import_jobs FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'VIEWER'));
DROP POLICY imports_write ON public.import_jobs;
CREATE POLICY imports_write ON public.import_jobs FOR ALL TO authenticated
  USING (private.has_org_role("orgId", 'EDITOR')) WITH CHECK (private.has_org_role("orgId", 'EDITOR'));

DROP POLICY audit_read ON public.audit_logs;
CREATE POLICY audit_read ON public.audit_logs FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'ADMIN'));
DROP POLICY audit_insert ON public.audit_logs;
CREATE POLICY audit_insert ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (private.has_org_role("orgId", 'VIEWER'));

DROP FUNCTION IF EXISTS public.has_org_role(uuid, public.org_role);
DROP FUNCTION IF EXISTS public.shares_org(uuid);