/** Selectable basemap styles for the map (admin layer switcher). */
export type BasemapId = "default" | "satellite" | "hybrid" | "terrain" | "streets";

export interface Basemap {
  id: BasemapId;
  label: string;
  /** Tile URL. All sources are key-free. */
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
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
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
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagery &amp; labels &copy; Esri",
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
