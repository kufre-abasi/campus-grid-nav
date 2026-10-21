import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Rectangle, Marker, Polyline, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { cellDegrees, gridBounds, specFromBounds, type GridSpec } from "@/lib/grid-builder";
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
  /** Keep the grid anchored: no click-to-place and no move handle. */
  lockCenter?: boolean;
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

/**
 * Viewport-adaptive cell lines on a canvas: draws every cell edge when zoomed
 * in, and every Nth edge (≤ ~60 per axis) when zoomed out, so any grid size
 * stays visible without creating thousands of layers.
 */
function AdaptiveGridLines({ spec, color }: { spec: GridSpec; color: string }) {
  const map = useMap();
  useEffect(() => {
    const renderer = L.canvas({ padding: 0.2 });
    const layer = L.layerGroup().addTo(map);
    const { dLat, dLng } = cellDegrees(spec);
    const [[S, W], [N, E]] = gridBounds(spec);
    const TARGET = 60;
    const draw = () => {
      layer.clearLayers();
      const v = map.getBounds();
      const vs = Math.max(S, v.getSouth()), vn = Math.min(N, v.getNorth());
      const vw = Math.max(W, v.getWest()), ve = Math.min(E, v.getEast());
      if (vs >= vn || vw >= ve) return;
      const stepR = Math.max(1, Math.ceil((vn - vs) / dLat / TARGET));
      const stepC = Math.max(1, Math.ceil((ve - vw) / dLng / TARGET));
      const full = stepR === 1 && stepC === 1;
      const opts = { renderer, color, weight: full ? 0.6 : 0.5, opacity: full ? 0.6 : 0.45, interactive: false };
      const r0 = Math.ceil((vs - S) / dLat / stepR) * stepR;
      for (let r = Math.max(stepR, r0); r < spec.rows && S + r * dLat <= vn; r += stepR) {
        const lat = S + r * dLat;
        L.polyline([[lat, vw], [lat, ve]], opts).addTo(layer);
      }
      const c0 = Math.ceil((vw - W) / dLng / stepC) * stepC;
      for (let c = Math.max(stepC, c0); c < spec.cols && W + c * dLng <= ve; c += stepC) {
        const lng = W + c * dLng;
        L.polyline([[vs, lng], [vn, lng]], opts).addTo(layer);
      }
    };
    draw();
    map.on("moveend zoomend", draw);
    return () => {
      map.off("moveend zoomend", draw);
      layer.remove();
    };
  }, [map, spec, color]);
  return null;
}

/** Interactive grid placement: drag to move, drag the corner to resize. */
export default function GridAreaPicker({ spec, theme = "light", onChange, lockCenter }: Props) {
  const bounds = useMemo(() => gridBounds(spec), [spec]);

  const [basemap, setBasemap] = useState<BasemapId>("default");
  const base = getBasemap(basemap);
  const tiles =
    base.url ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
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
        {!lockCenter && <ClickToPlace spec={spec} onChange={onChange} />}

        <Rectangle
          bounds={bounds}
          pathOptions={{ color: gridColor, weight: 2, fillOpacity: 0.08 }}
        />
        <AdaptiveGridLines spec={spec} color={gridColor} />

        {/* Move handle (grid centre) */}
        {!lockCenter && <Marker
          position={[spec.centerLat, spec.centerLng]}
          icon={handleIcon("✥")}
          draggable
          eventHandlers={{
            drag: (e) => {
              const { lat, lng } = (e.target as L.Marker).getLatLng();
              onChange({ ...spec, centerLat: lat, centerLng: lng });
            },
          }}
        />}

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
