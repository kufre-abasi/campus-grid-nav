# Project architecture

- Store optional per-feature map colors in `public.features.color` as validated six-digit hex, and render null with legacy category styling; this keeps imported and older features unchanged while sharing colors across editor and public maps.
- Grid resizing must vacate all retained geocodes before assigning final deterministic codes, then persist campus dimensions; this prevents unique-key collisions and partial metadata updates.
- Apply campus preference ordering in the shared browser API, preserving all returned campuses; all admin selectors then use the same default without duplicated selection logic.
- Store survey classification in GeoJSON properties.controlOrder while retaining category control; maps can show classification without breaking grid-anchor checks.- Build full grid cell lists in the browser from the campus spec (buildGridCells) and only read edited or occupied cells from the database; 5 m grids have 100k+ rows and paging them all causes timeouts.
- Grow grids on the edges with the `extend_campus_grid` database function (role-checked, single-pass renumbering under a deferrable unique code constraint); the row-by-row `apply_grid_extension` path is only for small grids.
