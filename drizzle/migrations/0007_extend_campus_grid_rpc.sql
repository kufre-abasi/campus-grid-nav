CREATE OR REPLACE FUNCTION public.extend_campus_grid(p_campus_id uuid, p_south integer, p_west integer, p_campus jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_org uuid; v_code text; v_rows int; v_cols int; v_size int; v_lat float8; v_lng float8;
  v_dlat float8; v_dlng float8; v_south float8; v_west float8;
  v_renum int := 0; v_ins int := 0;
BEGIN
  SELECT "orgId" INTO v_org FROM public.campuses WHERE id = p_campus_id;
  IF v_org IS NULL OR NOT private.has_org_role(v_org, 'EDITOR'::public.org_role) THEN
    RAISE EXCEPTION 'Not authorized to extend this campus grid';
  END IF;
  IF coalesce(p_south,0) < 0 OR coalesce(p_west,0) < 0 THEN
    RAISE EXCEPTION 'Only whole cells can be added on the edges';
  END IF;

  UPDATE public.campuses
  SET name = COALESCE(p_campus->>'name', name),
      address = CASE WHEN p_campus ? 'address' THEN p_campus->>'address' ELSE address END,
      "centerLat" = (p_campus->>'centerLat')::float8,
      "centerLng" = (p_campus->>'centerLng')::float8,
      "gridRows" = (p_campus->>'gridRows')::int,
      "gridCols" = (p_campus->>'gridCols')::int,
      code = COALESCE(p_campus->>'code', code),
      version = version + 1, "updatedAt" = now()
  WHERE id = p_campus_id
  RETURNING coalesce(code,'CAMPUS'), "gridRows", "gridCols", "gridSizeM", "centerLat", "centerLng"
  INTO v_code, v_rows, v_cols, v_size, v_lat, v_lng;

  v_dlat := v_size / 111320.0;
  v_dlng := v_size / (111320.0 * cos(radians(v_lat)));
  v_south := v_lat - v_rows * v_dlat / 2;
  v_west := v_lng - v_cols * v_dlng / 2;

  IF p_south > 0 OR p_west > 0 THEN
    -- Vacate codes first so renumbering can never collide.
    UPDATE public.grids SET geocode = '__TMP__' || id::text, row = row + p_south, col = col + p_west
    WHERE "campusId" = p_campus_id;
    UPDATE public.grids
    SET geocode = private.grid_geocode(v_code, row, col),
        "centerLat" = v_south + (row + 0.5) * v_dlat,
        "centerLng" = v_west + (col + 0.5) * v_dlng,
        "updatedAt" = now()
    WHERE "campusId" = p_campus_id;
    GET DIAGNOSTICS v_renum = ROW_COUNT;
  END IF;

  INSERT INTO public.grids ("orgId","campusId",geocode,row,col,"centerLat","centerLng")
  SELECT v_org, p_campus_id, private.grid_geocode(v_code, r, k), r, k,
         v_south + (r + 0.5) * v_dlat, v_west + (k + 0.5) * v_dlng
  FROM generate_series(0, v_rows - 1) r, generate_series(0, v_cols - 1) k
  WHERE NOT EXISTS (SELECT 1 FROM public.grids g WHERE g."campusId" = p_campus_id AND g.row = r AND g.col = k);
  GET DIAGNOSTICS v_ins = ROW_COUNT;

  INSERT INTO public.audit_logs ("orgId","userId",action,entity,"entityId",diff)
  VALUES (v_org, auth.uid(), 'campus.grid.extend', 'campus', p_campus_id::text,
    jsonb_build_object('inserted', v_ins, 'renumbered', v_renum, 'south', p_south, 'west', p_west,
                       'gridRows', v_rows, 'gridCols', v_cols));

  RETURN jsonb_build_object('inserted', v_ins, 'renumbered', v_renum);
END $$;
REVOKE ALL ON FUNCTION public.extend_campus_grid(uuid, integer, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extend_campus_grid(uuid, integer, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION private.grid_geocode(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION private.grid_row_label(integer) TO authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;