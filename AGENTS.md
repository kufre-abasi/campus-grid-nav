# Project architecture

- Store optional per-feature map colors in `public.features.color` as validated six-digit hex, and render null with legacy category styling; this keeps imported and older features unchanged while sharing colors across editor and public maps.
- Grid resizing must vacate all retained geocodes before assigning final deterministic codes, then persist campus dimensions; this prevents unique-key collisions and partial metadata updates.