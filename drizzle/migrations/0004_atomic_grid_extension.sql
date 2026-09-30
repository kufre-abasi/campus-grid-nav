CREATE OR REPLACE FUNCTION public.apply_grid_extension(
  p_campus_id uuid,
  p_orphan_ids uuid[],
  p_assignments jsonb,
  p_inserts jsonb,
  p_campus jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_id uuid;
  v_inserted integer := 0;
  v_removed integer := 0;
  v_assigned integer := 0;
BEGIN
  SELECT "orgId" INTO v_org_id
  FROM public.campuses
  WHERE id = p_campus_id;

  IF v_org_id IS NULL OR NOT private.has_org_role(v_org_id, 'EDITOR'::public.org_role) THEN
    RAISE EXCEPTION 'Not authorized to extend this campus grid';
  END IF;

  IF COALESCE(array_length(p_orphan_ids, 1), 0) > 0 THEN
    DELETE FROM public.grids
    WHERE "campusId" = p_campus_id
      AND id = ANY(p_orphan_ids);
    GET DIAGNOSTICS v_removed = ROW_COUNT;
  END IF;

  UPDATE public.grids AS g
  SET geocode = '__TMP__' || g.id::text,
      "updatedAt" = now()
  FROM jsonb_to_recordset(COALESCE(p_assignments, '[]'::jsonb)) AS a(id uuid)
  WHERE g.id = a.id
    AND g."campusId" = p_campus_id;

  UPDATE public.grids AS g
  SET geocode = a.geocode,
      row = a.row,
      col = a.col,
      "centerLat" = a."centerLat",
      "centerLng" = a."centerLng",
      "updatedAt" = now()
  FROM jsonb_to_recordset(COALESCE(p_assignments, '[]'::jsonb)) AS a(
    id uuid,
    geocode text,
    row integer,
    col integer,
    "centerLat" double precision,
    "centerLng" double precision
  )
  WHERE g.id = a.id
    AND g."campusId" = p_campus_id;
  GET DIAGNOSTICS v_assigned = ROW_COUNT;

  INSERT INTO public.grids (
    "orgId", "campusId", geocode, row, col, "centerLat", "centerLng"
  )
  SELECT
    v_org_id,
    p_campus_id,
    i.geocode,
    i.row,
    i.col,
    i."centerLat",
    i."centerLng"
  FROM jsonb_to_recordset(COALESCE(p_inserts, '[]'::jsonb)) AS i(
    geocode text,
    row integer,
    col integer,
    "centerLat" double precision,
    "centerLng" double precision
  );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  UPDATE public.campuses
  SET name = COALESCE(p_campus->>'name', name),
      address = CASE WHEN p_campus ? 'address' THEN p_campus->>'address' ELSE address END,
      "centerLat" = COALESCE((p_campus->>'centerLat')::double precision, "centerLat"),
      "centerLng" = COALESCE((p_campus->>'centerLng')::double precision, "centerLng"),
      "gridRows" = COALESCE((p_campus->>'gridRows')::integer, "gridRows"),
      "gridCols" = COALESCE((p_campus->>'gridCols')::integer, "gridCols"),
      "gridSizeM" = COALESCE((p_campus->>'gridSizeM')::integer, "gridSizeM"),
      code = COALESCE(p_campus->>'code', code),
      version = version + 1,
      "updatedAt" = now()
  WHERE id = p_campus_id
    AND "orgId" = v_org_id;

  INSERT INTO public.audit_logs ("orgId", "userId", action, entity, "entityId", diff)
  VALUES (
    v_org_id,
    auth.uid(),
    'campus.grid.extend',
    'campus',
    p_campus_id::text,
    jsonb_build_object(
      'inserted', v_inserted,
      'assigned', v_assigned,
      'removed', v_removed,
      'gridRows', p_campus->'gridRows',
      'gridCols', p_campus->'gridCols'
    )
  );

  RETURN jsonb_build_object(
    'inserted', v_inserted,
    'assigned', v_assigned,
    'removed', v_removed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_grid_extension(uuid, uuid[], jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_grid_extension(uuid, uuid[], jsonb, jsonb, jsonb) TO authenticated, service_role;

COMMENT ON FUNCTION public.apply_grid_extension(uuid, uuid[], jsonb, jsonb, jsonb) IS 'Atomically repairs, renumbers, extends, and versions one campus grid.';