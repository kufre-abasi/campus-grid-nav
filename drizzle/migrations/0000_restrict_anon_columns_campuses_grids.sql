-- Limit anonymous (public) reads to only the columns needed for the public map.
-- Internal identifiers (orgId, version) and internal annotations (grids.label, grids.notes)
-- must not be exposed to anonymous users on published campuses.

-- campuses: revoke blanket anon SELECT, grant only public-display columns
REVOKE SELECT ON public.campuses FROM anon;
GRANT SELECT (id, name, address, "centerLat", "centerLng", "gridRows", "gridCols", "gridSizeM", published, "publishedAt", "updatedAt")
  ON public.campuses TO anon;

-- grids: revoke blanket anon SELECT, grant only public-display columns
REVOKE SELECT ON public.grids FROM anon;
GRANT SELECT (id, "campusId", geocode, row, col, "centerLat", "centerLng")
  ON public.grids TO anon;