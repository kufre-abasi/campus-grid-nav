import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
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
import { MapPin, Navigation, Search, Pencil, Crosshair, Grid3x3, Trash2 } from "lucide-react";

const CampusMap = lazy(() => import("@/components/CampusMap"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GeoGrid Campus — Grid-Based Campus Navigation & Geocoding" },
      { name: "description", content: "Interactive grid-based GIS for campus spatial identification, geocoding, and navigation." },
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

function Index() {
  const [showGrid, setShowGrid] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [selectedGrid, setSelectedGrid] = useState<Grid | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [route, setRoute] = useState<[number, number][] | null>(null);
  const [revLat, setRevLat] = useState("");
  const [revLng, setRevLng] = useState("");
  const [revResult, setRevResult] = useState<Grid | null>(null);
  const [drawMode, setDrawMode] = useState<DrawMode>("none");
  const [pendingDraw, setPendingDraw] = useState<[number, number][]>([]);
  const [drawnFeatures, setDrawnFeatures] = useState<DrawnFeature[]>([]);
  const [featureName, setFeatureName] = useState("");
  const [featureCategory, setFeatureCategory] = useState("Custom");
  const [geoError, setGeoError] = useState<string | null>(null);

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

  const distanceM = route && route.length === 2 ? haversine(route[0], route[1]) : 0;

  function detectLocation() {
    setGeoError(null);
    if (!navigator.geolocation) {
      // Fallback: drop near campus center
      setUserLocation(CAMPUS_CENTER);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserLocation([pos.coords.latitude, pos.coords.longitude]),
      () => {
        setGeoError("Location unavailable. Using campus center as origin.");
        setUserLocation(CAMPUS_CENTER);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function navigateTo(b: Building) {
    setSelectedBuilding(b);
    const origin = userLocation ?? CAMPUS_CENTER;
    if (!userLocation) setUserLocation(CAMPUS_CENTER);
    setRoute([origin, [b.lat, b.lng]]);
  }

  function reverseLookup() {
    const lat = parseFloat(revLat);
    const lng = parseFloat(revLng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return;
    setRevResult(findGridByCoord(lat, lng));
  }

  function onMapClick(lat: number, lng: number) {
    if (drawMode === "none") return;
    if (drawMode === "point") {
      setPendingDraw([[lat, lng]]);
    } else {
      setPendingDraw(prev => [...prev, [lat, lng]]);
    }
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

  return (
    <div className="flex h-screen w-full flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Grid3x3 className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-base font-semibold leading-tight">GeoGrid Campus</h1>
            <p className="text-xs text-muted-foreground">Grid-based geocoding & navigation</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{GRIDS.length} cells</Badge>
          <Badge variant="secondary">{BUILDINGS.length} sites</Badge>
          <Button size="sm" variant={showGrid ? "default" : "outline"} onClick={() => setShowGrid(s => !s)}>
            <Grid3x3 className="h-4 w-4" /> Grid
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="w-full overflow-y-auto border-b bg-card lg:w-96 lg:border-b-0 lg:border-r">
          <Tabs defaultValue="search" className="w-full">
            <TabsList className="m-3 grid grid-cols-4">
              <TabsTrigger value="search"><Search className="h-4 w-4" /></TabsTrigger>
              <TabsTrigger value="nav"><Navigation className="h-4 w-4" /></TabsTrigger>
              <TabsTrigger value="reverse"><Crosshair className="h-4 w-4" /></TabsTrigger>
              <TabsTrigger value="edit"><Pencil className="h-4 w-4" /></TabsTrigger>
            </TabsList>

            <TabsContent value="search" className="space-y-3 px-3 pb-4">
              <Label>Forward Geocoding</Label>
              <Input
                placeholder="Search building or SQ1…SQ100"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="space-y-2">
                {results.length === 0 && query && (
                  <p className="text-xs text-muted-foreground">No matches.</p>
                )}
                {results.map((r, i) => (
                  <Card key={i} className="cursor-pointer p-3 hover:bg-accent"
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
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </Card>
                ))}
              </div>

              {(selectedBuilding || selectedGrid) && (
                <Card className="space-y-1 p-3">
                  <div className="text-xs font-semibold text-muted-foreground">Selected</div>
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

            <TabsContent value="nav" className="space-y-3 px-3 pb-4">
              <Label>Navigation</Label>
              <Button onClick={detectLocation} variant="outline" className="w-full">
                <Crosshair className="h-4 w-4" /> Detect my location
              </Button>
              {geoError && <p className="text-xs text-destructive">{geoError}</p>}
              {userLocation && (
                <p className="text-xs text-muted-foreground">
                  Origin: {userLocation[0].toFixed(5)}, {userLocation[1].toFixed(5)} ·{" "}
                  {findGridByCoord(userLocation[0], userLocation[1])?.geocode ?? "outside grid"}
                </p>
              )}
              <Label className="pt-2">Destination</Label>
              <Select onValueChange={(v) => {
                const b = BUILDINGS.find(x => x.id === v);
                if (b) navigateTo(b);
              }}>
                <SelectTrigger><SelectValue placeholder="Choose destination" /></SelectTrigger>
                <SelectContent>
                  {BUILDINGS.map(b => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {route && (
                <Card className="space-y-1 p-3">
                  <div className="text-sm font-medium">Route ready</div>
                  <div className="text-xs text-muted-foreground">
                    Straight-line distance: {distanceM.toFixed(0)} m · ~{Math.max(1, Math.round(distanceM / 80))} min walk
                  </div>
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => setRoute(null)}>
                    Clear route
                  </Button>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="reverse" className="space-y-3 px-3 pb-4">
              <Label>Reverse Geocoding</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Latitude" value={revLat} onChange={e => setRevLat(e.target.value)} />
                <Input placeholder="Longitude" value={revLng} onChange={e => setRevLng(e.target.value)} />
              </div>
              <Button className="w-full" onClick={reverseLookup}>Lookup grid cell</Button>
              {revResult ? (
                <Card className="p-3 text-sm">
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

            <TabsContent value="edit" className="space-y-3 px-3 pb-4">
              <Label>GIS Editing</Label>
              <div className="grid grid-cols-3 gap-2">
                {(["point", "line", "polygon"] as DrawMode[]).map(m => (
                  <Button key={m} size="sm" variant={drawMode === m ? "default" : "outline"}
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
              <Input placeholder="Feature name" value={featureName} onChange={e => setFeatureName(e.target.value)} />
              <Input placeholder="Category" value={featureCategory} onChange={e => setFeatureCategory(e.target.value)} />
              <div className="flex gap-2">
                <Button className="flex-1" onClick={saveFeature} disabled={pendingDraw.length === 0}>
                  Save feature
                </Button>
                <Button variant="outline" onClick={() => setPendingDraw([])}>Reset</Button>
              </div>
              {drawnFeatures.length > 0 && (
                <div className="space-y-1 pt-2">
                  <div className="text-xs font-semibold text-muted-foreground">Saved ({drawnFeatures.length})</div>
                  {drawnFeatures.map(f => (
                    <div key={f.id} className="flex items-center justify-between rounded-md border px-2 py-1 text-xs">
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

        <main className="relative min-h-[60vh] flex-1">
          <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading map…</div>}>
            <CampusMap
              showGrid={showGrid}
              selectedBuilding={selectedBuilding}
              userLocation={userLocation}
              route={route}
              drawMode={drawMode}
              drawnFeatures={drawnFeatures}
              pendingDraw={pendingDraw}
              onMapClick={onMapClick}
              onGridClick={(g) => { setSelectedGrid(g); setSelectedBuilding(null); }}
              onBuildingClick={(b) => { setSelectedBuilding(b); setSelectedGrid(GRIDS.find(g => g.id === b.gridId) ?? null); }}
            />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
