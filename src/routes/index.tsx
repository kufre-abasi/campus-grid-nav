import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  BUILDINGS, GRIDS, CAMPUS_CENTER, findGridByCoord,
  type Building, type Grid,
} from "@/lib/campus-data";
import type { DrawMode, DrawnFeature } from "@/components/CampusMap";
import { MapPin, Navigation, Search, Pencil, Crosshair, Grid3x3, Trash2, History, Clock, Route as RouteIcon, Loader2, X } from "lucide-react";

const CampusMap = lazy(() => import("@/components/CampusMap"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GeoGrid Campus — Smart Grid Navigation" },
      { name: "description", content: "A smooth, intelligent grid-based GIS for campus navigation, geocoding, and route planning." },
    ],
  }),
  component: Index,
});

function haversine(a: [number, number], b: [number, number]) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

interface HistoryEntry {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  geocode?: string;
  ts: number;
}

interface RouteInfo {
  coords: [number, number][];
  distance: number; // meters
  duration: number; // seconds (walking)
  source: "osrm" | "fallback";
}

const HISTORY_KEY = "geogrid:history";

async function fetchWalkingRoute(from: [number, number], to: [number, number]): Promise<RouteInfo> {
  try {
    const url = `https://router.project-osrm.org/route/v1/foot/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("routing failed");
    const data = await res.json();
    const r = data.routes?.[0];
    if (!r) throw new Error("no route");
    const coords: [number, number][] = r.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]);
    return { coords, distance: r.distance, duration: r.duration, source: "osrm" };
  } catch {
    const distance = haversine(from, to);
    return { coords: [from, to], distance, duration: distance / 1.25, source: "fallback" };
  }
}

function fmtDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function Index() {
  const [showGrid, setShowGrid] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [selectedGrid, setSelectedGrid] = useState<Grid | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [destination, setDestination] = useState<Building | null>(null);
  const [revLat, setRevLat] = useState("");
  const [revLng, setRevLng] = useState("");
  const [revResult, setRevResult] = useState<Grid | null>(null);
  const [drawMode, setDrawMode] = useState<DrawMode>("none");
  const [pendingDraw, setPendingDraw] = useState<[number, number][]>([]);
  const [drawnFeatures, setDrawnFeatures] = useState<DrawnFeature[]>([]);
  const [featureName, setFeatureName] = useState("");
  const [featureCategory, setFeatureCategory] = useState("Custom");
  const [geoError, setGeoError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [tripStart, setTripStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  // Load history
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw));
    } catch {}
  }, []);

  // Live ticker for ETA countdown
  useEffect(() => {
    if (!tripStart) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tripStart]);

  function pushHistory(entry: Omit<HistoryEntry, "ts">) {
    setHistory(prev => {
      const filtered = prev.filter(e => e.id !== entry.id);
      const next = [{ ...entry, ts: Date.now() }, ...filtered].slice(0, 20);
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }

  function clearHistory() {
    setHistory([]);
    try { localStorage.removeItem(HISTORY_KEY); } catch {}
  }

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const b = BUILDINGS.filter(x =>
      x.name.toLowerCase().includes(q) || x.category.toLowerCase().includes(q),
    ).slice(0, 6);
    const g = GRIDS.filter(x => x.geocode.toLowerCase() === q).slice(0, 3);
    return [
      ...b.map(x => ({ kind: "building" as const, item: x })),
      ...g.map(x => ({ kind: "grid" as const, item: x })),
    ];
  }, [query]);

  function detectLocation() {
    setGeoError(null);
    if (!navigator.geolocation) {
      setUserLocation(CAMPUS_CENTER);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserLocation([pos.coords.latitude, pos.coords.longitude]),
      () => {
        setGeoError("Location unavailable — using campus center.");
        setUserLocation(CAMPUS_CENTER);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  async function navigateTo(b: Building) {
    setSelectedBuilding(b);
    setSelectedGrid(GRIDS.find(g => g.id === b.gridId) ?? null);
    setDestination(b);
    const origin = userLocation ?? CAMPUS_CENTER;
    if (!userLocation) setUserLocation(CAMPUS_CENTER);
    setRouteLoading(true);
    setRouteInfo(null);
    const info = await fetchWalkingRoute(origin, [b.lat, b.lng]);
    setRouteInfo(info);
    setRouteLoading(false);
    setTripStart(Date.now());
    pushHistory({
      id: b.id, name: b.name, category: b.category,
      lat: b.lat, lng: b.lng,
      geocode: GRIDS.find(g => g.id === b.gridId)?.geocode,
    });
  }

  function clearRoute() {
    setRouteInfo(null);
    setDestination(null);
    setTripStart(null);
  }

  function reverseLookup() {
    const lat = parseFloat(revLat);
    const lng = parseFloat(revLng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return;
    setRevResult(findGridByCoord(lat, lng));
  }

  function onMapClick(lat: number, lng: number) {
    if (drawMode === "none") return;
    if (drawMode === "point") setPendingDraw([[lat, lng]]);
    else setPendingDraw(prev => [...prev, [lat, lng]]);
  }

  function saveFeature() {
    if (pendingDraw.length === 0 || drawMode === "none") return;
    const f: DrawnFeature = {
      id: `f-${Date.now()}`,
      type: drawMode,
      name: featureName || `Feature ${drawnFeatures.length + 1}`,
      category: featureCategory,
      coords: pendingDraw,
    };
    setDrawnFeatures(prev => [...prev, f]);
    setPendingDraw([]);
    setFeatureName("");
    setDrawMode("none");
  }

  // ETA countdown
  const elapsed = tripStart ? (now - tripStart) / 1000 : 0;
  const remaining = routeInfo ? Math.max(0, routeInfo.duration - elapsed) : 0;
  const progress = routeInfo && routeInfo.duration > 0
    ? Math.min(100, (elapsed / routeInfo.duration) * 100) : 0;
  const arrival = routeInfo ? new Date(Date.now() + remaining * 1000) : null;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
      {/* Header */}
      <header className="relative z-20 flex items-center justify-between border-b border-border/60 bg-background/70 px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-[0_8px_24px_-8px_oklch(0.72_0.17_200_/_0.7)]">
            <Grid3x3 className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight">GeoGrid Campus</h1>
            <p className="text-[11px] text-muted-foreground">Smart grid navigation & geocoding</p>
          </div>
        </div>
        <div className="hidden items-center gap-2 md:flex">
          <Badge variant="secondary" className="bg-secondary/60 backdrop-blur">{GRIDS.length} cells</Badge>
          <Badge variant="secondary" className="bg-secondary/60 backdrop-blur">{BUILDINGS.length} sites</Badge>
          <Button size="sm" variant={showGrid ? "default" : "outline"} onClick={() => setShowGrid(s => !s)}>
            <Grid3x3 className="h-4 w-4" /> Grid
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Sidebar */}
        <aside className="w-full overflow-y-auto border-b border-border/60 bg-sidebar/60 backdrop-blur-xl lg:w-[380px] lg:border-b-0 lg:border-r">
          <Tabs defaultValue="search" className="w-full">
            <TabsList className="m-3 grid grid-cols-5 bg-secondary/50">
              <TabsTrigger value="search"><Search className="h-4 w-4" /></TabsTrigger>
              <TabsTrigger value="nav"><Navigation className="h-4 w-4" /></TabsTrigger>
              <TabsTrigger value="history"><History className="h-4 w-4" /></TabsTrigger>
              <TabsTrigger value="reverse"><Crosshair className="h-4 w-4" /></TabsTrigger>
              <TabsTrigger value="edit"><Pencil className="h-4 w-4" /></TabsTrigger>
            </TabsList>

            {/* Search */}
            <TabsContent value="search" className="space-y-3 px-3 pb-4">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Forward Geocoding</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search building or SQ1…SQ100"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9 bg-secondary/50 border-border/60 focus-visible:ring-primary"
                />
              </div>
              <div className="space-y-2">
                {results.length === 0 && query && (
                  <p className="text-xs text-muted-foreground">No matches.</p>
                )}
                {results.map((r, i) => (
                  <Card key={i}
                    className="group cursor-pointer border-border/60 bg-card/60 p-3 transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-[0_8px_24px_-12px_oklch(0.72_0.17_200_/_0.5)]"
                    onClick={() => {
                      if (r.kind === "building") {
                        setSelectedBuilding(r.item);
                        setSelectedGrid(GRIDS.find(g => g.id === r.item.gridId) ?? null);
                      } else {
                        setSelectedGrid(r.item);
                        setSelectedBuilding(null);
                      }
                    }}>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium">
                          {r.kind === "building" ? r.item.name : r.item.geocode}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {r.kind === "building"
                            ? `${r.item.category} · ${GRIDS.find(g => g.id === r.item.gridId)?.geocode}`
                            : `Cell row ${r.item.row + 1}, col ${r.item.col + 1}`}
                        </div>
                      </div>
                      <MapPin className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
                    </div>
                  </Card>
                ))}
              </div>

              {(selectedBuilding || selectedGrid) && (
                <Card className="space-y-1 border-border/60 bg-card/60 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Selected</div>
                  {selectedBuilding && (
                    <div className="text-sm">{selectedBuilding.name} <span className="text-muted-foreground">· {selectedBuilding.category}</span></div>
                  )}
                  {selectedGrid && (
                    <div className="text-xs text-muted-foreground">
                      {selectedGrid.geocode} · {selectedGrid.centerLat.toFixed(5)}, {selectedGrid.centerLng.toFixed(5)}
                    </div>
                  )}
                  {selectedBuilding && (
                    <Button size="sm" className="mt-2 w-full" onClick={() => navigateTo(selectedBuilding)}>
                      <Navigation className="h-4 w-4" /> Navigate here
                    </Button>
                  )}
                </Card>
              )}
            </TabsContent>

            {/* Navigation */}
            <TabsContent value="nav" className="space-y-3 px-3 pb-4">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Navigation</Label>
              <Button onClick={detectLocation} variant="outline" className="w-full border-border/60 bg-secondary/40">
                <Crosshair className="h-4 w-4" /> Detect my location
              </Button>
              {geoError && <p className="text-xs text-destructive">{geoError}</p>}
              {userLocation && (
                <p className="text-xs text-muted-foreground">
                  Origin: {userLocation[0].toFixed(5)}, {userLocation[1].toFixed(5)} ·{" "}
                  <span className="text-foreground/80">{findGridByCoord(userLocation[0], userLocation[1])?.geocode ?? "outside grid"}</span>
                </p>
              )}
              <Label className="pt-2 text-xs uppercase tracking-wider text-muted-foreground">Destination</Label>
              <Select onValueChange={(v) => {
                const b = BUILDINGS.find(x => x.id === v);
                if (b) navigateTo(b);
              }}>
                <SelectTrigger className="bg-secondary/50 border-border/60"><SelectValue placeholder="Choose destination" /></SelectTrigger>
                <SelectContent>
                  {BUILDINGS.map(b => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {routeLoading && (
                <Card className="flex items-center gap-2 border-border/60 bg-card/60 p-3 text-sm">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" /> Computing best walking route…
                </Card>
              )}

              {routeInfo && destination && (
                <Card className="space-y-3 overflow-hidden border-border/60 bg-gradient-to-br from-card/80 to-secondary/40 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-xs uppercase tracking-wider text-muted-foreground">En route to</div>
                      <div className="text-sm font-semibold">{destination.name}</div>
                    </div>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={clearRoute}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg bg-background/40 p-2 text-center">
                      <Clock className="mx-auto h-3.5 w-3.5 text-primary" />
                      <div className="mt-1 text-sm font-semibold tabular-nums">{fmtDuration(remaining)}</div>
                      <div className="text-[10px] text-muted-foreground">remaining</div>
                    </div>
                    <div className="rounded-lg bg-background/40 p-2 text-center">
                      <RouteIcon className="mx-auto h-3.5 w-3.5 text-primary" />
                      <div className="mt-1 text-sm font-semibold tabular-nums">
                        {routeInfo.distance < 1000 ? `${Math.round(routeInfo.distance)}m` : `${(routeInfo.distance / 1000).toFixed(2)}km`}
                      </div>
                      <div className="text-[10px] text-muted-foreground">distance</div>
                    </div>
                    <div className="rounded-lg bg-background/40 p-2 text-center">
                      <Navigation className="mx-auto h-3.5 w-3.5 text-primary" />
                      <div className="mt-1 text-sm font-semibold tabular-nums">
                        {arrival ? arrival.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--:--"}
                      </div>
                      <div className="text-[10px] text-muted-foreground">arrival</div>
                    </div>
                  </div>

                  <div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-background/40">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-1000"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                      <span>{Math.round(progress)}% complete</span>
                      <span>{routeInfo.source === "osrm" ? "Routed via streets" : "Direct line (offline)"}</span>
                    </div>
                  </div>
                </Card>
              )}
            </TabsContent>

            {/* History */}
            <TabsContent value="history" className="space-y-3 px-3 pb-4">
              <div className="flex items-center justify-between">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Visited Locations</Label>
                {history.length > 0 && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={clearHistory}>
                    Clear
                  </Button>
                )}
              </div>
              {history.length === 0 && (
                <Card className="border-dashed border-border/60 bg-card/40 p-6 text-center text-xs text-muted-foreground">
                  No history yet. Navigate to a location and it will appear here.
                </Card>
              )}
              <div className="space-y-2">
                {history.map((h) => {
                  const b = BUILDINGS.find(x => x.id === h.id);
                  return (
                    <Card key={h.id + h.ts}
                      className="group cursor-pointer border-border/60 bg-card/60 p-3 transition-all hover:border-primary/50"
                      onClick={() => b && navigateTo(b)}>
                      <div className="flex items-center justify-between">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{h.name}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {h.category}{h.geocode ? ` · ${h.geocode}` : ""} · {new Date(h.ts).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                          </div>
                        </div>
                        <Navigation className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
                      </div>
                    </Card>
                  );
                })}
              </div>
            </TabsContent>

            {/* Reverse geocoding */}
            <TabsContent value="reverse" className="space-y-3 px-3 pb-4">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Reverse Geocoding</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Latitude" value={revLat} onChange={e => setRevLat(e.target.value)} className="bg-secondary/50 border-border/60" />
                <Input placeholder="Longitude" value={revLng} onChange={e => setRevLng(e.target.value)} className="bg-secondary/50 border-border/60" />
              </div>
              <Button className="w-full" onClick={reverseLookup}>Lookup grid cell</Button>
              {revResult ? (
                <Card className="border-border/60 bg-card/60 p-3 text-sm">
                  <div className="font-medium">{revResult.geocode}</div>
                  <div className="text-xs text-muted-foreground">
                    Center: {revResult.centerLat.toFixed(5)}, {revResult.centerLng.toFixed(5)}
                  </div>
                </Card>
              ) : revLat && revLng ? (
                <p className="text-xs text-muted-foreground">Coordinate is outside the campus grid.</p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Tip: try {CAMPUS_CENTER[0].toFixed(4)}, {CAMPUS_CENTER[1].toFixed(4)}
              </p>
            </TabsContent>

            {/* GIS Editing */}
            <TabsContent value="edit" className="space-y-3 px-3 pb-4">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">GIS Editing</Label>
              <div className="grid grid-cols-3 gap-2">
                {(["point", "line", "polygon"] as DrawMode[]).map(m => (
                  <Button key={m} size="sm" variant={drawMode === m ? "default" : "outline"}
                    className="capitalize"
                    onClick={() => { setDrawMode(m); setPendingDraw([]); }}>
                    {m}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {drawMode === "none"
                  ? "Pick a tool, then click the map to add vertices."
                  : `Mode: ${drawMode}. Click map to add ${drawMode === "point" ? "1 point" : "vertices"}. Pending: ${pendingDraw.length}`}
              </p>
              <Input placeholder="Feature name" value={featureName} onChange={e => setFeatureName(e.target.value)} className="bg-secondary/50 border-border/60" />
              <Input placeholder="Category" value={featureCategory} onChange={e => setFeatureCategory(e.target.value)} className="bg-secondary/50 border-border/60" />
              <div className="flex gap-2">
                <Button className="flex-1" onClick={saveFeature} disabled={pendingDraw.length === 0}>
                  Save feature
                </Button>
                <Button variant="outline" onClick={() => setPendingDraw([])}>Reset</Button>
              </div>
              {drawnFeatures.length > 0 && (
                <div className="space-y-1 pt-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Saved ({drawnFeatures.length})</div>
                  {drawnFeatures.map(f => (
                    <div key={f.id} className="flex items-center justify-between rounded-md border border-border/60 bg-card/40 px-2 py-1 text-xs">
                      <span>{f.name} <span className="text-muted-foreground">· {f.type}</span></span>
                      <Button size="icon" variant="ghost" className="h-6 w-6"
                        onClick={() => setDrawnFeatures(prev => prev.filter(x => x.id !== f.id))}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </aside>

        {/* Map */}
        <main className="relative min-h-[60vh] flex-1">
          <Suspense fallback={
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading map…
            </div>
          }>
            <CampusMap
              showGrid={showGrid}
              selectedBuilding={selectedBuilding}
              userLocation={userLocation}
              route={routeInfo?.coords ?? null}
              drawMode={drawMode}
              drawnFeatures={drawnFeatures}
              pendingDraw={pendingDraw}
              onMapClick={onMapClick}
              onGridClick={(g) => { setSelectedGrid(g); setSelectedBuilding(null); }}
              onBuildingClick={(b) => { setSelectedBuilding(b); setSelectedGrid(GRIDS.find(g => g.id === b.gridId) ?? null); }}
            />
          </Suspense>

          {/* Floating ETA pill on map */}
          {routeInfo && destination && (
            <div className="pointer-events-none absolute left-1/2 top-4 z-[1000] -translate-x-1/2">
              <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-border/60 bg-card/80 px-4 py-2 shadow-[0_10px_40px_-10px_oklch(0_0_0_/_0.6)] backdrop-blur-xl">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-primary">
                  <Navigation className="h-3.5 w-3.5" />
                </div>
                <div className="text-xs">
                  <div className="font-semibold tabular-nums">
                    {fmtDuration(remaining)} <span className="text-muted-foreground">to {destination.name}</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {routeInfo.distance < 1000 ? `${Math.round(routeInfo.distance)} m` : `${(routeInfo.distance / 1000).toFixed(2)} km`} · arrive {arrival?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </div>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={clearRoute}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
