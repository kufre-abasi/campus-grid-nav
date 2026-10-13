CREATE OR REPLACE FUNCTION private.grid_row_label(n integer) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE out text := ''; v integer := greatest(n,0);
BEGIN
  LOOP
    out := chr(65 + (v % 26)) || out;
    v := v / 26 - 1;
    EXIT WHEN v < 0;
  END LOOP;
  RETURN out;
END $$;
CREATE OR REPLACE FUNCTION private.grid_geocode(p_code text, p_row integer, p_col integer) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT p_code || '-' || private.grid_row_label(p_row) || lpad((p_col+1)::text, greatest(2, length((p_col+1)::text)), '0')
$$;