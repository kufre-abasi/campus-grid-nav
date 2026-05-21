import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Rectangle, Marker, Popup, Polyline, CircleMarker, useMapEvents, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { BUILDINGS, CAMPUS_CENTER, GRIDS, type Building, type Grid, findGridByCoord } from "@/lib/campus-data";

// Fix default marker icons in Leaflet with bundlers
const DefaultIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

export type DrawMode = "none" | "point" | "line" | "polygon";

export interface DrawnFeature {
  id: string;
  type: "point" | "line" | "polygon";
  name: string;
  category: string;
  coords: [number, number][];
}

interface Props {
  showGrid: boolean;
  selectedBuilding: Building | null;
  userLocation: [number, number] | null;
  route: [number, number][] | null;
  drawMode: DrawMode;
  drawnFeatures: DrawnFeature[];
  pendingDraw: [number, number][];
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

function FlyTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, 19, { duration: 0.8 });
  }, [target, map]);
  return null;
}

export default function CampusMap(props: Props) {
  const {
    showGrid, selectedBuilding, userLocation, route,
    drawMode, drawnFeatures, pendingDraw,
    onMapClick, onGridClick, onBuildingClick,
  } = props;

  const flyTarget = selectedBuilding ? ([selectedBuilding.lat, selectedBuilding.lng] as [number, number]) : null;

  return (
    <MapContainer
      center={CAMPUS_CENTER}
      zoom={18}
      className="h-full w-full"
      style={{ background: "var(--color-muted)" }}
    >
      <TileLayer
        attribution='&copy; OpenStreetMap'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {showGrid && GRIDS.map((g) => (
        <Rectangle
          key={g.id}
          bounds={g.bounds}
          pathOptions={{ color: "hsl(220 70% 50%)", weight: 1, fillOpacity: 0.05 }}
          eventHandlers={{ click: () => onGridClick(g) }}
        >
          <Popup>
            <div className="text-sm">
              <div className="font-semibold">{g.geocode}</div>
              <div>Lat: {g.centerLat.toFixed(6)}</div>
              <div>Lng: {g.centerLng.toFixed(6)}</div>
            </div>
          </Popup>
        </Rectangle>
      ))}

      {BUILDINGS.map((b) => (
        <Marker
          key={b.id}
          position={[b.lat, b.lng]}
          eventHandlers={{ click: () => onBuildingClick(b) }}
        >
          <Popup>
            <div className="text-sm">
              <div className="font-semibold">{b.name}</div>
              <div className="text-xs">{b.category}</div>
              <div className="text-xs">Geocode: {GRIDS.find(g => g.id === b.gridId)?.geocode}</div>
            </div>
          </Popup>
        </Marker>
      ))}

      {userLocation && (
        <CircleMarker
          center={userLocation}
          radius={8}
          pathOptions={{ color: "hsl(140 70% 40%)", fillColor: "hsl(140 70% 45%)", fillOpacity: 0.9 }}
        >
          <Popup>You are here</Popup>
        </CircleMarker>
      )}

      {route && route.length > 1 && (
        <Polyline positions={route} pathOptions={{ color: "hsl(20 90% 55%)", weight: 5, opacity: 0.85, dashArray: "8 6" }} />
      )}

      {drawnFeatures.map((f) => {
        if (f.type === "point") {
          return (
            <CircleMarker key={f.id} center={f.coords[0]} radius={6}
              pathOptions={{ color: "hsl(280 70% 50%)", fillOpacity: 1 }}>
              <Popup>{f.name} <br /><span className="text-xs">{f.category}</span></Popup>
            </CircleMarker>
          );
        }
        if (f.type === "line") {
          return <Polyline key={f.id} positions={f.coords} pathOptions={{ color: "hsl(280 70% 50%)", weight: 3 }} />;
        }
        return <Rectangle key={f.id} bounds={[f.coords[0], f.coords[f.coords.length - 1]]} pathOptions={{ color: "hsl(280 70% 50%)", fillOpacity: 0.3 }} />;
      })}

      {pendingDraw.length > 0 && (
        <>
          {pendingDraw.map((p, i) => (
            <CircleMarker key={i} center={p} radius={4} pathOptions={{ color: "hsl(280 90% 60%)" }} />
          ))}
          {pendingDraw.length > 1 && drawMode === "line" && (
            <Polyline positions={pendingDraw} pathOptions={{ color: "hsl(280 90% 60%)", dashArray: "4 4" }} />
          )}
        </>
      )}

      <ClickHandler onMapClick={onMapClick} />
      <FlyTo target={flyTarget} />
    </MapContainer>
  );
}
