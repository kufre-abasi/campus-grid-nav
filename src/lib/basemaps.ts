/** Selectable basemap styles for the map (admin layer switcher). */
export type BasemapId = "default" | "satellite" | "hybrid" | "terrain" | "streets";

export interface Basemap {
  id: BasemapId;
  label: string;
  /** Tile URL; "default" resolves from the active theme instead. */
  url?: string;
  attribution: string;
  subdomains?: string;
  maxZoom?: number;
  /** Optional labels/roads overlay drawn on top (used by hybrid). */
  overlayUrl?: string;
}

export const BASEMAPS: Basemap[] = [
  {
    id: "default",
    label: "Default",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
    subdomains: "abcd",
    maxZoom: 20,
  },
  {
    id: "satellite",
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
    maxZoom: 19,
  },
  {
    id: "hybrid",
    label: "Hybrid",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    overlayUrl:
      "https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png",
    attribution: "Imagery &copy; Esri &middot; Labels &copy; CARTO",
    subdomains: "abcd",
    maxZoom: 19,
  },
  {
    id: "terrain",
    label: "Terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenTopoMap &copy; OpenStreetMap contributors",
    subdomains: "abc",
    maxZoom: 17,
  },
  {
    id: "streets",
    label: "Streets",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    subdomains: "abc",
    maxZoom: 19,
  },
];

export function getBasemap(id: BasemapId | undefined): Basemap {
  return BASEMAPS.find((b) => b.id === id) ?? BASEMAPS[0];
}
