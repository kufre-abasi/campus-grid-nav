import { useEffect, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Rectangle,
  Polygon,
  Marker,
  Popup,
  Tooltip,
  Polyline,
  CircleMarker,
  useMapEvents,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair } from "lucide-react";
import { BUILDINGS, CAMPUS_CENTER, GRIDS, type Building, type Grid } from "@/lib/campus-data";
import { getBasemap, type BasemapId } from "@/lib/basemaps";
import { validFeatureColor } from "@/lib/feature-colors";

const buildingIcon = L.divIcon({
  className: "",
  html: `<div style="
    width:28px;height:28px;border-radius:50% 50% 50% 0;
    background:linear-gradient(135deg,oklch(0.72 0.17 200),oklch(0.55 0.18 250));
    transform:rotate(-45deg);
    box-shadow:0 4px 14px oklch(0 0 0 / 0.4), 0 0 0 2px white inset;
    display:flex;align-items:center;justify-content:center;">
    <div style="width:8px;height:8px;border-radius:50%;background:white;transform:rotate(45deg);"></div>
  </div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 26],
  popupAnchor: [0, -24],
});

const userIcon = L.divIcon({
  className: "",
  html: `<div class="user-dot"></div>`,
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

export type DrawMode = "none" | "point" | "line" | "polygon";

export interface DrawnFeature {
  id: string;
  type: "point" | "line" | "polygon";
  name: string;
  category: string;
  color?: string | null;
  controlOrder?: number;
  coords: [number, number][];
}

interface Props {
  showGrid: boolean;
  /** Basemap style; defaults to the theme-driven CARTO tiles. */
  basemap?: BasemapId;
  /** Published campus data; falls back to the bundled demo campus. */
  grids?: Grid[];
  buildings?: Building[];
  center?: [number, number];
  theme: "light" | "dark";
  selectedBuilding: Building | null;
  userLocation: [number, number] | null;
  route: [number, number][] | null;
  drawMode: DrawMode;
  drawnFeatures: DrawnFeature[];
  pendingDraw: [number, number][];
  pendingColor?: string;
  onMapClick: (lat: number, lng: number) => void;
  onGridClick: (g: Grid) => void;
  onBuildingClick: (b: Building) => void;
}

function ClickHandler({ onMapClick }: { onMapClick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

/**
 * One-shot fly: only re-centers when the target identity changes.
 * After the initial fly, the user can pan/zoom freely without being snapped back.
 */
function FlyTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  const last = useRef<string>("");
  useEffect(() => {
    if (!target) return;
    const sig = `${target[0].toFixed(6)},${target[1].toFixed(6)}`;
    if (sig === last.current) return;
    last.current = sig;
    map.flyTo(target, 19, { duration: 0.9 });
  }, [target, map]);
  return null;
}

/**
 * One-shot fit: frames a route only when its endpoints change. User stays in
 * control of pan/zoom thereafter (Google-Maps-style flexible viewport).
 */
function FitRoute({ route }: { route: [number, number][] | null }) {
  const map = useMap();
  const last = useRef<string>("");
  useEffect(() => {
    if (!route || route.length < 2) return;
    const a = route[0],
      b = route[route.length - 1];
    const sig = `${a[0].toFixed(5)},${a[1].toFixed(5)}|${b[0].toFixed(5)},${b[1].toFixed(5)}|${route.length}`;
    if (sig === last.current) return;
    last.current = sig;
    const bounds = L.latLngBounds(route as [number, number][]);
    map.fitBounds(bounds, { padding: [60, 60], maxZoom: 19 });
  }, [route, map]);
  return null;
}

/** Floating recenter button — appears whenever there is a known anchor. */
function RecenterControl({ anchor }: { anchor: [number, number] | null }) {
  const map = useMap();
  if (!anchor) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        map.flyTo(anchor, Math.max(map.getZoom(), 18), { duration: 0.6 });
      }}
      className="absolute bottom-24 right-3 z-[600] grid h-11 w-11 place-items-center rounded-full border border-border/60 bg-card/90 text-foreground shadow-lg backdrop-blur-xl transition hover:bg-card lg:bottom-6"
      title="Re-center"
      aria-label="Re-center map"
    >
      <Crosshair className="h-4 w-4" />
    </button>
  );
}

/**
 * Draws only the cells inside the current view (5 m grids have 100k+ cells).
 * When too many would be visible, the user is asked to zoom in.
 */
function VisibleGrid({
  grids,
  color,
  onGridClick,
}: {
  grids: Grid[];
  color: string;
  onGridClick: (g: Grid) => void;
}) {
  const map = useMap();
  const [view, setView] = useState(() => map.getBounds());
  useMapEvents({ moveend: () => setView(map.getBounds()), zoomend: () => setView(map.getBounds()) });
  const MAX = 2500;
  const visible: Grid[] = [];
  let tooMany = false;
  for (const g of grids) {
    const [[s, w], [n, e]] = g.bounds;
    if (n < view.getSouth() || s > view.getNorth() || e < view.getWest() || w > view.getEast()) continue;
    if (visible.length >= MAX) {
      tooMany = true;
      break;
    }
    visible.push(g);
  }
  if (tooMany) return null;
  return (
    <>
      {visible.map((g) => (
        <Rectangle
          key={g.id}
          bounds={g.bounds}
          pathOptions={{ color, weight: 0.6, fillOpacity: 0.04, opacity: 0.5 }}
          eventHandlers={{ click: () => onGridClick(g) }}
        >
          <Popup>
            <div className="text-sm">
              <div className="font-semibold">{g.geocode}</div>
              <div className="text-xs opacity-70">
                {g.centerLat.toFixed(6)}, {g.centerLng.toFixed(6)}
              </div>
            </div>
          </Popup>
        </Rectangle>
      ))}
    </>
  );
}

export default function CampusMap(props: Props) {
  const {
    showGrid,
    theme,
    basemap = "default",
    grids = GRIDS,
    buildings = BUILDINGS,
    center = CAMPUS_CENTER,
    selectedBuilding,
    userLocation,
    route,
    drawMode,
    drawnFeatures,
    pendingDraw,
    pendingColor,
    onMapClick,
    onGridClick,
    onBuildingClick,
  } = props;

  const flyTarget = selectedBuilding
    ? ([selectedBuilding.lat, selectedBuilding.lng] as [number, number])
    : null;

  const base = getBasemap(basemap);
  const isImagery = base.id === "satellite" || base.id === "hybrid";

  const tileUrl =
    base.url ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

  const gridColor = isImagery
    ? "oklch(0.95 0.16 100)"
    : theme === "dark"
      ? "oklch(0.74 0.16 200)"
      : "oklch(0.32 0.06 175)";
  const routeColor = theme === "dark" ? "oklch(0.85 0.16 200)" : "oklch(0.32 0.06 175)";
  const routeHalo = theme === "dark" ? "oklch(0.74 0.16 200)" : "oklch(0.42 0.07 175)";

  return (
    <MapContainer center={center} zoom={18} className="h-full w-full" zoomControl={false}>
      <TileLayer
        key={base.id}
        attribution={base.attribution}
        url={tileUrl}
        subdomains={base.subdomains ?? "abcd"}
        maxZoom={base.maxZoom ?? 20}
      />
      {base.overlayUrl && (
        <TileLayer url={base.overlayUrl} subdomains="abcd" maxZoom={base.maxZoom ?? 20} />
      )}

      {showGrid && <VisibleGrid grids={grids} color={gridColor} onGridClick={onGridClick} />}

      {buildings.map((b) => (
        <Marker
          key={b.id}
          position={[b.lat, b.lng]}
          icon={buildingIcon}
          eventHandlers={{ click: () => onBuildingClick(b) }}
        >
          <Popup>
            <div className="text-sm">
              <div className="font-semibold">{b.name}</div>
              <div className="text-xs opacity-70">{b.category}</div>
              <div className="text-xs opacity-70">
                Geocode: {grids.find((g) => g.id === b.gridId)?.geocode ?? "off-grid"}
              </div>
            </div>
          </Popup>
        </Marker>
      ))}

      {userLocation && (
        <Marker position={userLocation} icon={userIcon}>
          <Popup>You are here</Popup>
        </Marker>
      )}

      {route && route.length > 1 && (
        <>
          <Polyline
            positions={route}
            pathOptions={{ color: routeHalo, weight: 12, opacity: 0.18 }}
          />
          <Polyline
            positions={route}
            pathOptions={{
              color: routeColor,
              weight: 5,
              opacity: 0.95,
              lineCap: "round",
              lineJoin: "round",
              dashArray: "1 12",
              className: "route-line",
            }}
          />
        </>
      )}

      {drawnFeatures.map((f) => {
        if (!f.coords || f.coords.length === 0) return null;
        const isControl = f.category.toLowerCase() === "control";
        const featureColor = validFeatureColor(f.color) ? f.color : isControl
          ? "var(--map-control-point)" :
          f.category?.toLowerCase().includes("path") || f.category?.toLowerCase().includes("road")
            ? theme === "dark"
              ? "oklch(0.85 0.16 90)"
              : "oklch(0.55 0.14 70)"
            : "oklch(0.7 0.18 320)";
        const popup = (
          <Popup>
            <div className="text-sm">
              <div className="font-semibold">{f.name}</div>
              <div className="text-xs opacity-70">
                {f.controlOrder === 2 ? "Second-order control point" : f.category} · {f.type}
              </div>
              <div className="text-xs opacity-70">
                {f.coords[0][0].toFixed(6)}, {f.coords[0][1].toFixed(6)}
              </div>
            </div>
          </Popup>
        );
        if (f.type === "point") {
          return (
            <CircleMarker
              key={f.id}
              center={f.coords[0]}
              radius={isControl ? 8 : 6}
              pathOptions={{ color: featureColor, fillColor: featureColor, fillOpacity: 1 }}
            >
              {popup}
              {isControl && (
                <Tooltip permanent direction="top" offset={[0, -10]} className="control-point-label">
                  <span className="font-semibold">{f.name}</span>
                  {f.controlOrder === 2 && <div className="text-xs">Second-order control point</div>}
                </Tooltip>
              )}
            </CircleMarker>
          );
        }
        if (f.type === "line") {
          return (
            <Polyline
              key={f.id}
              positions={f.coords}
              pathOptions={{
                color: featureColor,
                weight: 4,
                opacity: 0.9,
                lineCap: "round",
                lineJoin: "round",
              }}
            >
              {popup}
            </Polyline>
          );
        }
        return (
          <Polygon
            key={f.id}
            positions={f.coords}
            pathOptions={{
              color: featureColor,
              weight: 2,
              fillColor: featureColor,
              fillOpacity: 0.2,
            }}
          >
            {popup}
          </Polygon>
        );
      })}

      {pendingDraw.length > 0 && (
        <>
          {pendingDraw.map((p, i) => (
            <CircleMarker
              key={i}
              center={p}
              radius={4}
              pathOptions={{ color: pendingColor ?? "oklch(0.78 0.2 320)" }}
            />
          ))}
          {pendingDraw.length > 1 && drawMode === "line" && (
            <Polyline
              positions={pendingDraw}
              pathOptions={{ color: pendingColor ?? "oklch(0.78 0.2 320)", dashArray: "4 4" }}
            />
          )}
        </>
      )}

      <ClickHandler onMapClick={onMapClick} />
      <FlyTo target={flyTarget} />
      <FitRoute route={route} />
      <RecenterControl anchor={userLocation ?? flyTarget} />
    </MapContainer>
  );
}
