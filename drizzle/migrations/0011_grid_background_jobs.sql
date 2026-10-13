-- lovable-cron-fallback-reviewed: wake-on-enqueue queue processor; the job schedules itself only while grid jobs are pending and unschedules after drain.
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE TABLE public.grid_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "orgId" uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  "campusId" uuid NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  "userId" uuid,
  kind text NOT NULL DEFAULT 'extend',
  status text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','RUNNING','COMPLETED','FAILED','CANCELLED')),
  phase text NOT NULL DEFAULT 'renumber',
  cursor integer NOT NULL DEFAULT 0,
  params jsonb NOT NULL,
  done integer NOT NULL DEFAULT 0,
  total integer NOT NULL DEFAULT 0,
  renumbered integer NOT NULL DEFAULT 0,
  inserted integer NOT NULL DEFAULT 0,
  attempts integer NOT NULL DEFAULT 0,
  error text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "finishedAt" timestamptz
);
CREATE UNIQUE INDEX grid_jobs_one_active ON public.grid_jobs ("campusId") WHERE status IN ('QUEUED','RUNNING','FAILED');
CREATE INDEX grid_jobs_org_created ON public.grid_jobs ("orgId", "createdAt" DESC);

GRANT SELECT ON public.grid_jobs TO authenticated;
GRANT ALL ON public.grid_jobs TO service_role;
ALTER TABLE public.grid_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY grid_jobs_read ON public.grid_jobs FOR SELECT TO authenticated
  USING (private.has_org_role("orgId", 'VIEWER'::public.org_role));

CREATE OR REPLACE FUNCTION private.wake_grid_jobs() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grid-jobs') THEN
    PERFORM cron.schedule('grid-jobs', '10 seconds', 'CALL private.run_grid_jobs()');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.enqueue_grid_extension(p_campus_id uuid, p_south integer, p_west integer, p_campus jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c record; v_id uuid; v_rows int; v_cols int; v_s int := coalesce(p_south,0); v_w int := coalesce(p_west,0);
BEGIN
  SELECT * INTO c FROM public.campuses WHERE id = p_campus_id;
  IF c.id IS NULL OR NOT private.has_org_role(c."orgId", 'EDITOR'::public.org_role) THEN
    RAISE EXCEPTION 'Not authorized to extend this campus grid';
  END IF;
  v_rows := (p_campus->>'gridRows')::int; v_cols := (p_campus->>'gridCols')::int;
  IF v_s < 0 OR v_w < 0 OR v_rows < c."gridRows" + v_s OR v_cols < c."gridCols" + v_w THEN
    RAISE EXCEPTION 'Only whole cells can be added on the edges';
  END IF;
  IF EXISTS (SELECT 1 FROM public.grid_jobs WHERE "campusId" = p_campus_id AND status IN ('QUEUED','RUNNING','FAILED')) THEN
    RAISE EXCEPTION 'This campus already has an unfinished grid job. Retry or wait for it first.';
  END IF;
  INSERT INTO public.grid_jobs ("orgId","campusId","userId",phase,cursor,params,total)
  VALUES (c."orgId", p_campus_id, auth.uid(),
    CASE WHEN v_s > 0 OR v_w > 0 THEN 'renumber' ELSE 'insert' END,
    CASE WHEN v_s > 0 OR v_w > 0 THEN c."gridRows" - 1 ELSE 0 END,
    jsonb_build_object('south', v_s, 'west', v_w, 'oldRows', c."gridRows", 'oldCols', c."gridCols",
      'rows', v_rows, 'cols', v_cols, 'sizeM', c."gridSizeM",
      'code', coalesce(nullif(p_campus->>'code',''), c.code, 'CAMPUS'), 'campus', p_campus),
    CASE WHEN v_s > 0 OR v_w > 0 THEN c."gridRows" * c."gridCols" ELSE 0 END + v_rows * v_cols - c."gridRows" * c."gridCols")
  RETURNING id INTO v_id;
  PERFORM private.wake_grid_jobs();
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.retry_grid_job(p_job_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j record;
BEGIN
  SELECT * INTO j FROM public.grid_jobs WHERE id = p_job_id;
  IF j.id IS NULL OR NOT private.has_org_role(j."orgId", 'EDITOR'::public.org_role) THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF j.status <> 'FAILED' THEN RAISE EXCEPTION 'Only failed jobs can be retried'; END IF;
  UPDATE public.grid_jobs SET status = 'QUEUED', error = NULL, "updatedAt" = now() WHERE id = p_job_id;
  PERFORM private.wake_grid_jobs();
END $$;

CREATE OR REPLACE FUNCTION public.cancel_grid_job(p_job_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j record;
BEGIN
  SELECT * INTO j FROM public.grid_jobs WHERE id = p_job_id;
  IF j.id IS NULL OR NOT private.has_org_role(j."orgId", 'EDITOR'::public.org_role) THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF j.done > 0 OR j.status NOT IN ('QUEUED','FAILED') THEN
    RAISE EXCEPTION 'This job has already changed cells; retry it so the grid finishes consistently';
  END IF;
  UPDATE public.grid_jobs SET status = 'CANCELLED', "finishedAt" = now(), "updatedAt" = now() WHERE id = p_job_id;
END $$;

CREATE OR REPLACE FUNCTION private.grid_job_step(p_job_id uuid) RETURNS boolean LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE j record; p jsonb; v_s int; v_w int; v_band int; v_lo int; v_hi int; v_n int;
  v_lat float8; v_lng float8; v_dlat float8; v_dlng float8; v_south float8; v_west float8; cp jsonb;
BEGIN
  SELECT * INTO j FROM public.grid_jobs WHERE id = p_job_id FOR UPDATE;
  p := j.params; v_s := (p->>'south')::int; v_w := (p->>'west')::int;
  IF j.phase = 'renumber' THEN
    v_band := greatest(1, 20000 / greatest(1, (p->>'oldCols')::int));
    v_hi := j.cursor; v_lo := greatest(0, v_hi - v_band + 1);
    SET CONSTRAINTS "grids_campusId_geocode_key" DEFERRED;
    UPDATE public.grids SET row = row + v_s, col = col + v_w,
      geocode = private.grid_geocode(p->>'code', row + v_s, col + v_w), "updatedAt" = now()
    WHERE "campusId" = j."campusId" AND row BETWEEN v_lo AND v_hi;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    UPDATE public.grid_jobs SET cursor = CASE WHEN v_lo = 0 THEN 0 ELSE v_lo - 1 END,
      phase = CASE WHEN v_lo = 0 THEN 'insert' ELSE 'renumber' END,
      done = done + v_n, renumbered = renumbered + v_n, "updatedAt" = now() WHERE id = j.id;
    RETURN true;
  ELSIF j.phase = 'insert' THEN
    v_band := greatest(1, 20000 / greatest(1, (p->>'cols')::int));
    v_lo := j.cursor; v_hi := least((p->>'rows')::int - 1, v_lo + v_band - 1);
    cp := p->'campus';
    v_lat := (cp->>'centerLat')::float8; v_lng := (cp->>'centerLng')::float8;
    v_dlat := (p->>'sizeM')::int / 111320.0;
    v_dlng := (p->>'sizeM')::int / (111320.0 * cos(radians(v_lat)));
    v_south := v_lat - (p->>'rows')::int * v_dlat / 2;
    v_west := v_lng - (p->>'cols')::int * v_dlng / 2;
    INSERT INTO public.grids ("orgId","campusId",geocode,row,col,"centerLat","centerLng")
    SELECT j."orgId", j."campusId", private.grid_geocode(p->>'code', r, k), r, k,
      v_south + (r + 0.5) * v_dlat, v_west + (k + 0.5) * v_dlng
    FROM generate_series(v_lo, v_hi) r, generate_series(0, (p->>'cols')::int - 1) k
    WHERE NOT EXISTS (SELECT 1 FROM public.grids g WHERE g."campusId" = j."campusId" AND g.row = r AND g.col = k);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    UPDATE public.grid_jobs SET cursor = v_hi + 1,
      phase = CASE WHEN v_hi >= (p->>'rows')::int - 1 THEN 'finalize' ELSE 'insert' END,
      done = done + v_n, inserted = inserted + v_n, "updatedAt" = now() WHERE id = j.id;
    RETURN true;
  ELSE
    cp := p->'campus';
    UPDATE public.campuses SET name = COALESCE(cp->>'name', name),
      address = CASE WHEN cp ? 'address' THEN cp->>'address' ELSE address END,
      "centerLat" = (cp->>'centerLat')::float8, "centerLng" = (cp->>'centerLng')::float8,
      "gridRows" = (p->>'rows')::int, "gridCols" = (p->>'cols')::int, code = p->>'code',
      version = version + 1, "updatedAt" = now()
    WHERE id = j."campusId";
    INSERT INTO public.audit_logs ("orgId","userId",action,entity,"entityId",diff)
    VALUES (j."orgId", j."userId", 'campus.grid.extend', 'campus', j."campusId"::text,
      jsonb_build_object('job', j.id, 'inserted', j.inserted, 'renumbered', j.renumbered,
        'south', v_s, 'west', v_w, 'gridRows', p->'rows', 'gridCols', p->'cols'));
    UPDATE public.grid_jobs SET status = 'COMPLETED', phase = 'done', done = total,
      "finishedAt" = now(), "updatedAt" = now() WHERE id = j.id;
    RETURN false;
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE private.run_grid_jobs() LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_start timestamptz := clock_timestamp(); v_job uuid; v_err text;
BEGIN
  IF NOT pg_try_advisory_lock(hashtext('grid-jobs')) THEN RETURN; END IF;
  LOOP
    EXIT WHEN clock_timestamp() - v_start > interval '40 seconds';
    SELECT id INTO v_job FROM public.grid_jobs WHERE status IN ('QUEUED','RUNNING') ORDER BY "createdAt" LIMIT 1;
    EXIT WHEN v_job IS NULL;
    UPDATE public.grid_jobs SET status = 'RUNNING', attempts = attempts + CASE WHEN status = 'QUEUED' THEN 1 ELSE 0 END
      WHERE id = v_job;
    COMMIT;
    BEGIN
      PERFORM private.grid_job_step(v_job);
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      UPDATE public.grid_jobs SET status = 'FAILED', error = v_err, "updatedAt" = now() WHERE id = v_job;
    END;
    COMMIT;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.grid_jobs WHERE status IN ('QUEUED','RUNNING'))
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grid-jobs') THEN
    PERFORM cron.unschedule('grid-jobs');
  END IF;
  PERFORM pg_advisory_unlock(hashtext('grid-jobs'));
  COMMIT;
END $$;

REVOKE ALL ON FUNCTION public.enqueue_grid_extension(uuid, integer, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.retry_grid_job(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_grid_job(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_grid_extension(uuid, integer, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.retry_grid_job(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_grid_job(uuid) TO authenticated;
REVOKE ALL ON FUNCTION private.wake_grid_jobs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.grid_job_step(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON PROCEDURE private.run_grid_jobs() FROM PUBLIC, anon, authenticated;