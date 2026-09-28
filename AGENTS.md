# Project architecture

- Store optional per-feature map colors in `public.features.color` as validated six-digit hex, and render null with legacy category styling; this keeps imported and older features unchanged while sharing colors across editor and public maps.