import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Rectangle, Marker, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { buildGridCells, gridBounds, specFromBounds, type GridSpec } from "@/lib/grid-builder";
import { getBasemap, type BasemapId } from "@/lib/basemaps";
import BasemapPicker from "@/components/BasemapPicker";

const handleIcon = (label: string) =>
  L.divIcon({
    className: "",
    html: `<div style="
      width:22px;height:22px;border-radius:6px;
      background:var(--primary, #004741);color:#fff;
      display:flex;align-items:center;justify-content:center;
      font-size:11px;font-weight:700;
      box-shadow:0 2px 8px rgba(0,0,0,.35), 0 0 0 2px rgba(255,255,255,.85);
      cursor:grab;">${label}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });

interface Props {
  spec: GridSpec;
  theme?: "light" | "dark";
  /** Emitted while dragging the grid body or resize handle. */
  onChange: (spec: GridSpec) => void;
}

function Recenter({ spec }: { spec: GridSpec }) {
  const map = useMap();
  const last = useRef("");
  useEffect(() => {
    const key = `${spec.centerLat.toFixed(5)}:${spec.centerLng.toFixed(5)}`;
    if (last.current === key) return;
    last.current = key;
    map.setView([spec.centerLat, spec.centerLng], map.getZoom(), { animate: true });
  }, [map, spec.centerLat, spec.centerLng]);
  return null;
}

function ClickToPlace({ spec, onChange }: Props) {
  useMapEvents({
    click(e) {
      onChange({ ...spec, centerLat: e.latlng.lat, centerLng: e.latlng.lng });
    },
  });
  return null;
}

/** Interactive grid placement: drag to move, drag the corner to resize. */
export default function GridAreaPicker({ spec, theme = "light", onChange }: Props) {
  const bounds = useMemo(() => gridBounds(spec), [spec]);
  const cells = useMemo(() => (spec.rows * spec.cols <= 1200 ? buildGridCells(spec) : []), [spec]);

  const [basemap, setBasemap] = useState<BasemapId>("default");
  const base = getBasemap(basemap);
  const tiles =
    base.url ??
    (theme === "dark"
      ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
      : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png");
  const isImagery = base.id === "satellite" || base.id === "hybrid";
  const gridColor = isImagery ? "#facc15" : "#0ea5a2";

  const [[south, west], [north, east]] = bounds;

  return (
    <div className="relative h-full w-full">
      <BasemapPicker value={basemap} onChange={setBasemap} floating />
      <MapContainer
        center={[spec.centerLat, spec.centerLng]}
        zoom={16}
        className="h-full w-full"
        scrollWheelZoom
      >
        <TileLayer
          key={base.id}
          url={tiles}
          attribution={base.attribution}
          subdomains={base.subdomains ?? "abcd"}
          maxZoom={base.maxZoom ?? 20}
        />
        {base.overlayUrl && (
          <TileLayer url={base.overlayUrl} subdomains="abcd" maxZoom={base.maxZoom ?? 20} />
        )}
        <Recenter spec={spec} />
        <ClickToPlace spec={spec} onChange={onChange} />

        <Rectangle
          bounds={bounds}
          pathOptions={{ color: gridColor, weight: 2, fillOpacity: 0.08 }}
        />
        {cells.map((c) => (
          <Rectangle
            key={c.geocode}
            bounds={c.bounds}
            pathOptions={{ color: gridColor, weight: 0.5, opacity: 0.5, fillOpacity: 0 }}
          />
        ))}

        {/* Move handle (grid centre) */}
        <Marker
          position={[spec.centerLat, spec.centerLng]}
          icon={handleIcon("✥")}
          draggable
          eventHandlers={{
            drag: (e) => {
              const { lat, lng } = (e.target as L.Marker).getLatLng();
              onChange({ ...spec, centerLat: lat, centerLng: lng });
            },
          }}
        />

        {/* Resize handle (north-east corner) */}
        <Marker
          position={[north, east]}
          icon={handleIcon("⤡")}
          draggable
          eventHandlers={{
            drag: (e) => {
              const { lat, lng } = (e.target as L.Marker).getLatLng();
              const next = specFromBounds(
                [
                  [Math.min(south, lat), Math.min(west, lng)],
                  [Math.max(south, lat), Math.max(west, lng)],
                ],
                spec.sizeM,
              );
              onChange({
                ...spec,
                rows: next.rows,
                cols: next.cols,
                centerLat: next.centerLat,
                centerLng: next.centerLng,
              });
            },
          }}
        />
      </MapContainer>
    </div>
  );
}
