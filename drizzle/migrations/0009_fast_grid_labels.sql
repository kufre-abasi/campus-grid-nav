CREATE OR REPLACE FUNCTION private.grid_row_label(n integer) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN n < 26 THEN chr(65 + greatest(n,0))
    WHEN n < 702 THEN chr(64 + n / 26) || chr(65 + n % 26)
    ELSE chr(64 + (n / 26 - 1) / 26) || chr(65 + (n / 26 - 1) % 26) || chr(65 + n % 26)
  END
$$;
CREATE OR REPLACE FUNCTION private.grid_geocode(p_code text, p_row integer, p_col integer) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT p_code || '-' || private.grid_row_label(p_row) || lpad((p_col+1)::text, greatest(2, length((p_col+1)::text)), '0')
$$;