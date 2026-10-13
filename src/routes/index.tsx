import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { parseQuery, scoreFields } from "@/lib/nl-search";
import type { PublishedRoom } from "@/lib/published-campus";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { GRID_SIZE_M, type Building, type Grid } from "@/lib/campus-data";
import { usePublishedCampus } from "@/lib/published-campus";
import type { DrawMode, DrawnFeature } from "@/components/CampusMap";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTheme } from "@/lib/theme";
import { useAdmin } from "@/lib/admin";
import {
  MapPin,
  Navigation,
  Search,
  Pencil,
  Crosshair,
  Grid3x3,
  Trash2,
  History,
  Clock,
  Route as RouteIcon,
  Loader2,
  X,
  Sun,
  Moon,
  Shield,
  Star,
  Bookmark,
  ChevronRight,
  ArrowUp,
  ArrowUpRight,
  ArrowUpLeft,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  ListChecks,
} from "lucide-react";

import BasemapPicker from "@/components/BasemapPicker";
import { type BasemapId } from "@/lib/basemaps";

const CampusMap = lazy(() => import("@/components/CampusMap"));

export const Route = createFileRoute("/")({ staticData: { sitemap: true },
  validateSearch: (s: Record<string, unknown>): { office?: string } =>
    typeof s.office === "string" ? { office: s.office } : {},
  head: () => ({
    meta: [
      { title: "GeoGrid Campus — Smart Grid Navigation" },
      {
        name: "description",
        content: "Search campus buildings and offices in plain language and get walking directions.",
      },
      { property: "og:title", content: "GeoGrid Campus — Smart Grid Navigation" },
      {
        property: "og:description",
        content: "Search campus buildings and offices in plain language and get walking directions.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

/* ---------------- utils ---------------- */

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

function fmtDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function fmtDistance(m: number) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

/* ---------------- types ---------------- */

interface HistoryEntry {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  geocode?: string;
  ts: number;
}

interface SavedRoute {
  id: string;
  name: string;
  destId: string;
  destName: string;
  profile: RouteProfile;
  ts: number;
}

interface Review {
  id: string;
  destId: string;
  destName: string;
  rating: number;
  comment: string;
  ts: number;
}

type RouteProfile = "foot" | "bike" | "car";

interface Step {
  instruction: string;
  distance: number;
  duration: number;
  icon:
    | "straight"
    | "left"
    | "right"
    | "slight-left"
    | "slight-right"
    | "uturn"
    | "arrive"
    | "depart";
}

interface RouteInfo {
  coords: [number, number][];
  distance: number;
  duration: number;
  steps: Step[];
  source: "osrm" | "fallback";
  profile: RouteProfile;
}

const HISTORY_KEY = "geogrid:history";
const SAVED_KEY = "geogrid:saved";
const REVIEWS_KEY = "geogrid:reviews";

/* ---------------- routing ---------------- */

function humanizeStep(step: any): Step {
  const m = step.maneuver ?? {};
  const type: string = m.type ?? "";
  const modifier: string = m.modifier ?? "";
  const name: string = step.name || "the path";

  let icon: Step["icon"] = "straight";
  if (type === "depart") icon = "depart";
  else if (type === "arrive") icon = "arrive";
  else if (modifier.includes("uturn")) icon = "uturn";
  else if (modifier.includes("slight left")) icon = "slight-left";
  else if (modifier.includes("slight right")) icon = "slight-right";
  else if (modifier.includes("left")) icon = "left";
  else if (modifier.includes("right")) icon = "right";

  let instruction = "Continue";
  if (type === "depart") instruction = `Head ${modifier || "out"} on ${name}`;
  else if (type === "arrive") instruction = `Arrive at destination`;
  else if (type === "turn") instruction = `Turn ${modifier} onto ${name}`;
  else if (type === "new name") instruction = `Continue onto ${name}`;
  else if (type === "merge") instruction = `Merge ${modifier} onto ${name}`;
  else if (type === "roundabout") instruction = `Take the roundabout`;
  else if (type === "fork") instruction = `Keep ${modifier} at the fork`;
  else if (type === "end of road") instruction = `Turn ${modifier} onto ${name}`;
  else instruction = `Continue on ${name}`;

  return {
    instruction,
    distance: step.distance ?? 0,
    duration: step.duration ?? 0,
    icon,
  };
}

async function fetchRoute(
  from: [number, number],
  to: [number, number],
  profile: RouteProfile,
): Promise<RouteInfo> {
  try {
    const url = `https://router.project-osrm.org/route/v1/${profile}/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("routing failed");
    const data = await res.json();
    const r = data.routes?.[0];
    if (!r) throw new Error("no route");
    const coords: [number, number][] = r.geometry.coordinates.map((c: [number, number]) => [
      c[1],
      c[0],
    ]);
    const steps: Step[] = (r.legs?.[0]?.steps ?? []).map(humanizeStep);
    return { coords, distance: r.distance, duration: r.duration, steps, source: "osrm", profile };
  } catch {
    const distance = haversine(from, to);
    const speed = profile === "car" ? 11.1 : profile === "bike" ? 4.2 : 1.25; // m/s
    return {
      coords: [from, to],
      distance,
      duration: distance / speed,
      steps: [
        {
          instruction: "Head toward destination",
          distance,
          duration: distance / speed,
          icon: "depart",
        },
        { instruction: "Arrive at destination", distance: 0, duration: 0, icon: "arrive" },
      ],
      source: "fallback",
      profile,
    };
  }
}

function StepIcon({ icon }: { icon: Step["icon"] }) {
  const cls = "h-4 w-4";
  switch (icon) {
    case "left":
      return <CornerUpLeft className={cls} />;
    case "right":
      return <CornerUpRight className={cls} />;
    case "slight-left":
      return <ArrowUpLeft className={cls} />;
    case "slight-right":
      return <ArrowUpRight className={cls} />;
    case "uturn":
      return <CornerUpLeft className={cls} />;
    case "arrive":
      return <Flag className={cls} />;
    case "depart":
      return <Navigation className={cls} />;
    default:
      return <ArrowUp className={cls} />;
  }
}

/* ---------------- main component ---------------- */

function Index() {
  const { theme, toggle: toggleTheme } = useTheme();
  const { isAdmin, toggle: toggleAdmin } = useAdmin();
  const isMobile = useIsMobile();
  const published = usePublishedCampus();

  // Published campus data (grid, buildings and map-editor features) with the
  // bundled demo campus as fallback until an admin publishes one.
  const GRIDS = published.grids;
  const BUILDINGS = published.buildings;
  const ROOMS = published.rooms;
  const CAMPUS_CENTER = published.center;
  const findGridByCoord = (lat: number, lng: number): Grid | null =>
    GRIDS.find(
      (g) =>
        lat >= g.bounds[0][0] &&
        lat <= g.bounds[1][0] &&
        lng >= g.bounds[0][1] &&
        lng <= g.bounds[1][1],
    ) ?? null;

  const [showGrid, setShowGrid] = useState(false);
  const [basemap, setBasemap] = useState<BasemapId>("default");
  const [query, setQuery] = useState("");
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [selectedGrid, setSelectedGrid] = useState<Grid | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [destination, setDestination] = useState<Building | null>(null);
  const [profile, setProfile] = useState<RouteProfile>("foot");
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
  const [saved, setSaved] = useState<SavedRoute[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [tripStart, setTripStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [mobilePanel, setMobilePanel] = useState(false);
  const [reviewFor, setReviewFor] = useState<Building | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [showSteps, setShowSteps] = useState(false);
  const [tappedPin, setTappedPin] = useState<{ lat: number; lng: number; geocode?: string } | null>(
    null,
  );
  const [selectedRoom, setSelectedRoom] = useState<PublishedRoom | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);
  const { office: officeParam } = Route.useSearch();

  function selectRoom(room: PublishedRoom) {
    setSelectedRoom(room);
    const host = BUILDINGS.find((b) => b.id === room.buildingId) ?? null;
    setSelectedBuilding(host);
    const lat = room.lat ?? host?.lat;
    const lng = room.lng ?? host?.lng;
    setSelectedGrid(
      host
        ? (GRIDS.find((g) => g.id === host.gridId) ?? null)
        : lat != null && lng != null
          ? findGridByCoord(lat, lng)
          : null,
    );
  }

  // Destination for the current selection (office → its own point or host building).
  const selectedTarget: Building | null = useMemo(() => {
    if (selectedRoom) {
      const lat = selectedRoom.lat ?? selectedBuilding?.lat;
      const lng = selectedRoom.lng ?? selectedBuilding?.lng;
      if (lat == null || lng == null) return null;
      return {
        id: `room-${selectedRoom.id}`,
        name: selectedRoom.name,
        category: selectedRoom.buildingName ? `Office · ${selectedRoom.buildingName}` : "Office",
        lat,
        lng,
        gridId: selectedBuilding?.gridId ?? findGridByCoord(lat, lng)?.id ?? "",
      };
    }
    return selectedBuilding;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRoom, selectedBuilding, GRIDS]);

  // Deep link from an office detail page: /?office=<id>
  useEffect(() => {
    if (!officeParam) return;
    const room = ROOMS.find((r) => r.id === officeParam);
    if (room) {
      selectRoom(room);
      setShowPrefs(true);
      if (isMobile) setMobilePanel(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officeParam, ROOMS, BUILDINGS]);

  // Load persisted
  useEffect(() => {
    try {
      const h = localStorage.getItem(HISTORY_KEY);
      if (h) setHistory(JSON.parse(h));
      const s = localStorage.getItem(SAVED_KEY);
      if (s) setSaved(JSON.parse(s));
      const r = localStorage.getItem(REVIEWS_KEY);
      if (r) setReviews(JSON.parse(r));
    } catch {}
  }, []);

  // Auto-request location on first load
  useEffect(() => {
    detectLocation();
  }, []);

  // Live ETA tick
  useEffect(() => {
    if (!tripStart) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tripStart]);

  function persist<T>(key: string, value: T) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function pushHistory(entry: Omit<HistoryEntry, "ts">) {
    setHistory((prev) => {
      const filtered = prev.filter((e) => e.id !== entry.id);
      const next = [{ ...entry, ts: Date.now() }, ...filtered].slice(0, 30);
      persist(HISTORY_KEY, next);
      return next;
    });
  }
  function removeHistory(id: string, ts: number) {
    setHistory((prev) => {
      const next = prev.filter((e) => !(e.id === id && e.ts === ts));
      persist(HISTORY_KEY, next);
      return next;
    });
  }
  function clearHistory() {
    setHistory([]);
    persist(HISTORY_KEY, []);
  }

  function saveCurrentRoute() {
    if (!destination || !routeInfo) return;
    const entry: SavedRoute = {
      id: `s-${Date.now()}`,
      name: `${destination.name} (${profile})`,
      destId: destination.id,
      destName: destination.name,
      profile,
      ts: Date.now(),
    };
    setSaved((prev) => {
      const next = [entry, ...prev].slice(0, 30);
      persist(SAVED_KEY, next);
      return next;
    });
  }
  function removeSaved(id: string) {
    setSaved((prev) => {
      const next = prev.filter((s) => s.id !== id);
      persist(SAVED_KEY, next);
      return next;
    });
  }

  function submitReview() {
    if (!reviewFor) return;
    const entry: Review = {
      id: `r-${Date.now()}`,
      destId: reviewFor.id,
      destName: reviewFor.name,
      rating: reviewRating,
      comment: reviewComment.trim(),
      ts: Date.now(),
    };
    setReviews((prev) => {
      const next = [entry, ...prev].slice(0, 100);
      persist(REVIEWS_KEY, next);
      return next;
    });
    setReviewFor(null);
    setReviewRating(5);
    setReviewComment("");
  }

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    const p = parseQuery(q);
    if (p.geocode) {
      const g = GRIDS.filter((x) => x.geocode.toLowerCase() === p.geocode).slice(0, 3);
      if (g.length) return g.map((x) => ({ kind: "grid" as const, item: x }));
    }
    const g = GRIDS.filter((x) => x.geocode.toLowerCase() === p.raw).slice(0, 3);
    const b = BUILDINGS.map((x) => ({
      x,
      s: scoreFields(p, [x.name, x.category, (x as { code?: string }).code]),
    }))
      .filter((r) => r.s > 0)
      .sort((a, c) => c.s - a.s)
      .slice(0, 6)
      .map((r) => r.x);
    let roomPool = ROOMS;
    let roomQuery = p;
    if (p.within) {
      const wp = parseQuery(p.within);
      roomPool = ROOMS.filter((r) => scoreFields(wp, [r.buildingName, r.faculty]) > 0);
      roomQuery = { ...p, terms: [], raw: "" };
    }
    if (p.floor) roomPool = roomPool.filter((r) => r.floor?.toLowerCase().includes(p.floor!));
    const o = roomPool
      .map((x) => ({
        x,
        s: roomQuery.terms.length
          ? scoreFields(roomQuery, [x.name, x.department, x.faculty, x.buildingName])
          : 1,
      }))
      .filter((r) => r.s > 0)
      .sort((a, c) => c.s - a.s)
      .slice(0, p.within ? 30 : 8)
      .map((r) => r.x);
    return [
      ...(p.within ? [] : b.map((x) => ({ kind: "building" as const, item: x }))),
      ...o.map((x) => ({ kind: "room" as const, item: x })),
      ...g.map((x) => ({ kind: "grid" as const, item: x })),
    ];
  }, [query, BUILDINGS, GRIDS, ROOMS]);

  function detectLocation(): Promise<[number, number] | null> {
    setGeoError(null);
    return new Promise((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setGeoError("Geolocation unsupported on this device.");
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc: [number, number] = [pos.coords.latitude, pos.coords.longitude];
          setUserLocation(loc);
          resolve(loc);
        },
        () => {
          setGeoError(
            "Location permission denied or unavailable. Tap the map to drop a start pin, or enable location.",
          );
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000 },
      );
    });
  }

  async function navigateTo(b: Building, prof: RouteProfile = profile) {
    setSelectedBuilding(b);
    setSelectedGrid(GRIDS.find((g) => g.id === b.gridId) ?? null);
    setDestination(b);
    setProfile(prof);
    let origin = userLocation;
    if (!origin) origin = await detectLocation();
    if (!origin) {
      setGeoError("Cannot start route without your location. Allow location access and try again.");
      return;
    }
    setRouteLoading(true);
    setRouteInfo(null);
    const info = await fetchRoute(origin, [b.lat, b.lng], prof);
    setRouteInfo(info);
    setRouteLoading(false);
    setTripStart(Date.now());
    pushHistory({
      id: b.id,
      name: b.name,
      category: b.category,
      lat: b.lat,
      lng: b.lng,
      geocode: GRIDS.find((g) => g.id === b.gridId)?.geocode,
    });
    if (isMobile) setMobilePanel(false);
  }

  async function navigateToCoord(lat: number, lng: number, prof: RouteProfile = profile) {
    const grid = findGridByCoord(lat, lng);
    const pseudo: Building = {
      id: `pin-${Date.now()}`,
      name: grid ? `Pin in ${grid.geocode}` : `Pin ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      category: grid ? "Custom pin" : "Off-grid pin",
      lat,
      lng,
      gridId: grid?.id ?? "",
    };
    await navigateTo(pseudo, prof);
  }

  function finishTrip() {
    if (destination) setReviewFor(destination);
    clearRoute();
  }

  function clearRoute() {
    setRouteInfo(null);
    setDestination(null);
    setTripStart(null);
    setShowSteps(false);
  }

  function reverseLookup() {
    const lat = parseFloat(revLat);
    const lng = parseFloat(revLng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return;
    setRevResult(findGridByCoord(lat, lng));
  }

  function onMapClick(lat: number, lng: number) {
    // Google-style: drop a pin and let the user decide what to do next.
    const grid = findGridByCoord(lat, lng);
    setTappedPin({ lat, lng, geocode: grid?.geocode });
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
    setDrawnFeatures((prev) => [...prev, f]);
    setPendingDraw([]);
    setFeatureName("");
    setDrawMode("none");
  }

  // ETA
  const elapsed = tripStart ? (now - tripStart) / 1000 : 0;
  const remaining = routeInfo ? Math.max(0, routeInfo.duration - elapsed) : 0;
  const progress =
    routeInfo && routeInfo.duration > 0 ? Math.min(100, (elapsed / routeInfo.duration) * 100) : 0;
  const arrival = routeInfo ? new Date(Date.now() + remaining * 1000) : null;

  /* ---------------- panels ---------------- */

  const Panel = (
    <Tabs defaultValue="search" className="w-full">
      <TabsList className="m-3 grid grid-cols-3 bg-secondary/60">
        <TabsTrigger value="search">
          <Search className="h-4 w-4" />
        </TabsTrigger>
        <TabsTrigger value="history">
          <History className="h-4 w-4" />
        </TabsTrigger>
        <TabsTrigger value="reverse">
          <Crosshair className="h-4 w-4" />
        </TabsTrigger>
      </TabsList>

      {/* Search + navigate */}
      <TabsContent value="search" className="space-y-3 px-3 pb-4">
        <Label className="text-xs uppercase tracking-wider text-muted-foreground">
          Search & navigate
        </Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder='Try "where is the bursary" or "offices in ADMIN1"'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 bg-secondary/40 border-border/60 focus-visible:ring-primary"
          />
        </div>
        {(selectedBuilding || selectedGrid || selectedRoom || routeInfo) && (
          <p className="text-xs text-muted-foreground">
            {results.length} match{results.length === 1 ? "" : "es"} for “{query.trim()}”
          </p>
        )}
        {!selectedBuilding && !selectedGrid && !selectedRoom && !routeInfo && (
          <div className="space-y-2">
            {results.length === 0 && query && (
              <p className="text-xs text-muted-foreground">No matches.</p>
            )}
            {results.map((r, i) => (
              <Card
                key={i}
                className="group cursor-pointer border-border/60 bg-card/70 p-3 transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                onClick={() => {
                  setShowPrefs(false);
                  if (r.kind === "building") {
                    setSelectedRoom(null);
                    setSelectedBuilding(r.item);
                    setSelectedGrid(GRIDS.find((g) => g.id === r.item.gridId) ?? null);
                  } else if (r.kind === "room") {
                    selectRoom(r.item);
                  } else {
                    setSelectedRoom(null);
                    setSelectedGrid(r.item);
                    setSelectedBuilding(null);
                  }
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      {r.kind === "grid" ? r.item.geocode : r.item.name}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {r.kind === "building"
                        ? `${r.item.category} · ${GRIDS.find((g) => g.id === r.item.gridId)?.geocode ?? "—"}`
                        : r.kind === "room"
                          ? [r.item.buildingName, r.item.floor && `Floor ${r.item.floor}`, r.item.department, r.item.geocode]
                              .filter(Boolean)
                              .join(" · ")
                          : `Cell row ${r.item.row + 1}, col ${r.item.col + 1}`}
                    </div>
                  </div>
                  <MapPin className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
                </div>
              </Card>
            ))}
          </div>
        )}

        {(selectedBuilding || selectedGrid || selectedRoom) && !routeInfo && (
          <Card className="space-y-1 border-primary/30 bg-card/80 p-3 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Selected
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                onClick={() => {
                  setSelectedBuilding(null);
                  setSelectedGrid(null);
                  setSelectedRoom(null);
                  setShowPrefs(false);
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
            {selectedRoom && (
              <div className="text-sm font-medium">
                {selectedRoom.name}
                {selectedRoom.floor && (
                  <span className="font-normal text-muted-foreground"> · Floor {selectedRoom.floor}</span>
                )}
              </div>
            )}
            {selectedBuilding && (
              <div className={selectedRoom ? "text-xs text-muted-foreground" : "text-sm"}>
                {selectedBuilding.name}{" "}
                <span className="text-muted-foreground">· {selectedBuilding.category}</span>
              </div>
            )}
            {selectedGrid && (
              <div className="text-xs text-muted-foreground">
                {selectedGrid.geocode} · {selectedGrid.centerLat.toFixed(5)},{" "}
                {selectedGrid.centerLng.toFixed(5)}
              </div>
            )}
            {selectedRoom && (
              <Link
                to="/offices/$officeId"
                params={{ officeId: selectedRoom.id }}
                className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-primary hover:underline"
              >
                View office details <ChevronRight className="h-3 w-3" />
              </Link>
            )}
            {selectedTarget && !showPrefs && (
              <Button size="sm" className="mt-2 w-full" onClick={() => setShowPrefs(true)}>
                <Navigation className="h-4 w-4" /> Navigate here
              </Button>
            )}
            {selectedTarget && showPrefs && (
              <div className="mt-2 space-y-2 border-t border-border/60 pt-3">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                  Route preferences
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {(["foot", "bike", "car"] as RouteProfile[]).map((p) => (
                    <Button
                      key={p}
                      size="sm"
                      variant={profile === p ? "default" : "outline"}
                      onClick={() => setProfile(p)}
                    >
                      {p === "foot" ? "Walk" : p === "bike" ? "Bike" : "Drive"}
                    </Button>
                  ))}
                </div>
                <Button
                  onClick={detectLocation}
                  variant="outline"
                  size="sm"
                  className="w-full border-border/60 bg-secondary/40"
                >
                  <Crosshair className="h-4 w-4" />{" "}
                  {userLocation ? "Refresh location" : "Detect my location"}
                </Button>
                {geoError && <p className="text-xs text-destructive">{geoError}</p>}
                {userLocation && (
                  <p className="text-xs text-muted-foreground">
                    From: {userLocation[0].toFixed(5)}, {userLocation[1].toFixed(5)} ·{" "}
                    <span className="text-foreground/80">
                      {findGridByCoord(userLocation[0], userLocation[1])?.geocode ?? "outside grid"}
                    </span>
                  </p>
                )}
                <Button size="sm" className="w-full" onClick={() => navigateTo(selectedTarget)}>
                  <RouteIcon className="h-4 w-4" /> Start route
                </Button>
              </div>
            )}
            {selectedRoom && !selectedTarget && (
              <p className="pt-1 text-xs text-muted-foreground">
                This office's location hasn't been mapped yet.
              </p>
            )}
          </Card>
        )}

        {routeInfo && (
          <div className="grid grid-cols-3 gap-2">
            {(["foot", "bike", "car"] as RouteProfile[]).map((p) => (
              <Button
                key={p}
                size="sm"
                variant={profile === p ? "default" : "outline"}
                onClick={() => destination && navigateTo(destination, p)}
              >
                {p === "foot" ? "Walk" : p === "bike" ? "Bike" : "Drive"}
              </Button>
            ))}
          </div>
        )}

        {routeLoading && (
          <Card className="flex items-center gap-2 border-border/60 bg-card/70 p-3 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-primary" /> Computing best route…
          </Card>
        )}

        {routeInfo && destination && (
          <Card className="space-y-3 overflow-hidden border-border/60 bg-gradient-to-br from-card/90 to-secondary/40 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  En route to
                </div>
                <div className="truncate text-sm font-semibold">{destination.name}</div>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={clearRoute}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Stat
                icon={<Clock className="h-3.5 w-3.5" />}
                value={fmtDuration(remaining)}
                label="remaining"
              />
              <Stat
                icon={<RouteIcon className="h-3.5 w-3.5" />}
                value={fmtDistance(routeInfo.distance)}
                label="distance"
              />
              <Stat
                icon={<Navigation className="h-3.5 w-3.5" />}
                value={
                  arrival
                    ? arrival.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                    : "--:--"
                }
                label="arrival"
              />
            </div>

            <div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-background/50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-1000"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                <span>{Math.round(progress)}% complete</span>
                <span>
                  {routeInfo.source === "osrm"
                    ? `Routed · ${routeInfo.profile}`
                    : "Direct (offline)"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                onClick={() => setShowSteps((s) => !s)}
              >
                <ListChecks className="h-4 w-4" /> {showSteps ? "Hide" : "Steps"} (
                {routeInfo.steps.length})
              </Button>
              <Button size="sm" variant="outline" onClick={saveCurrentRoute}>
                <Bookmark className="h-4 w-4" /> Save
              </Button>
              <Button size="sm" onClick={finishTrip}>
                <Flag className="h-4 w-4" /> Arrived
              </Button>
            </div>

            {showSteps && (
              <div className="max-h-60 space-y-1 overflow-y-auto rounded-md border border-border/60 bg-background/40 p-2">
                {routeInfo.steps.map((s, i) => (
                  <div key={i} className="flex items-start gap-2 rounded p-1.5 text-xs">
                    <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                      <StepIcon icon={s.icon} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="leading-snug">{s.instruction}</div>
                      {s.distance > 0 && (
                        <div className="text-[10px] text-muted-foreground">
                          {fmtDistance(s.distance)} · {fmtDuration(s.duration)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Saved routes */}
        {saved.length > 0 && (
          <div className="space-y-2 pt-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Saved routes
            </Label>
            {saved.map((s) => {
              const b = BUILDINGS.find((x) => x.id === s.destId);
              return (
                <Card
                  key={s.id}
                  className="flex items-center justify-between gap-2 border-border/60 bg-card/70 p-2.5"
                >
                  <button
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    onClick={() => b && navigateTo(b, s.profile)}
                  >
                    <Bookmark className="h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="truncate text-sm">{s.destName}</div>
                      <div className="text-[10px] text-muted-foreground capitalize">
                        {s.profile}
                      </div>
                    </div>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => removeSaved(s.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </Card>
              );
            })}
          </div>
        )}
      </TabsContent>

      {/* History */}
      <TabsContent value="history" className="space-y-3 px-3 pb-4">
        <div className="flex items-center justify-between">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">Activity</Label>
          {history.length > 0 && (
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={clearHistory}>
              Clear all
            </Button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Stat
            label="visits"
            value={String(history.length)}
            icon={<History className="h-3.5 w-3.5" />}
          />
          <Stat
            label="saved"
            value={String(saved.length)}
            icon={<Bookmark className="h-3.5 w-3.5" />}
          />
          <Stat
            label="reviews"
            value={String(reviews.length)}
            icon={<Star className="h-3.5 w-3.5" />}
          />
        </div>

        {history.length === 0 ? (
          <Card className="border-dashed border-border/60 bg-card/40 p-6 text-center text-xs text-muted-foreground">
            No history yet. Navigate to a location and it will appear here.
          </Card>
        ) : (
          <div className="space-y-3">
            {groupHistory(history).map(([label, items]) => (
              <div key={label}>
                <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {label}
                </div>
                <div className="space-y-1.5">
                  {items.map((h) => {
                    const b = BUILDINGS.find((x) => x.id === h.id);
                    return (
                      <Card
                        key={h.id + h.ts}
                        className="group flex items-center gap-2 border-border/60 bg-card/70 p-2.5 transition-colors hover:border-primary/50"
                      >
                        <button
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          onClick={() => b && navigateTo(b)}
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                            <MapPin className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium">{h.name}</div>
                            <div className="truncate text-[11px] text-muted-foreground">
                              {h.category}
                              {h.geocode ? ` · ${h.geocode}` : ""} · {timeAgo(h.ts)}
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
                        </button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 opacity-60 hover:opacity-100"
                          onClick={() => removeHistory(h.id, h.ts)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {reviews.length > 0 && (
          <div className="pt-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Recent reviews
            </Label>
            <div className="mt-2 space-y-1.5">
              {reviews.slice(0, 5).map((r) => (
                <Card key={r.id} className="border-border/60 bg-card/60 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate text-sm font-medium">{r.destName}</div>
                    <div className="flex shrink-0">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-3 w-3 ${i < r.rating ? "fill-primary text-primary" : "text-muted-foreground/40"}`}
                        />
                      ))}
                    </div>
                  </div>
                  {r.comment && (
                    <div className="mt-1 text-xs text-muted-foreground">{r.comment}</div>
                  )}
                </Card>
              ))}
            </div>
          </div>
        )}
      </TabsContent>

      {/* Reverse */}
      <TabsContent value="reverse" className="space-y-3 px-3 pb-4">
        <Label className="text-xs uppercase tracking-wider text-muted-foreground">
          Reverse Geocoding
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Input
            placeholder="Latitude"
            value={revLat}
            onChange={(e) => setRevLat(e.target.value)}
            className="bg-secondary/40 border-border/60"
          />
          <Input
            placeholder="Longitude"
            value={revLng}
            onChange={(e) => setRevLng(e.target.value)}
            className="bg-secondary/40 border-border/60"
          />
        </div>
        <Button className="w-full" onClick={reverseLookup}>
          Lookup grid cell
        </Button>
        {revResult ? (
          <Card className="border-border/60 bg-card/70 p-3 text-sm space-y-2">
            <div className="font-medium">{revResult.geocode}</div>
            <div className="text-xs text-muted-foreground">
              Center: {revResult.centerLat.toFixed(5)}, {revResult.centerLng.toFixed(5)}
            </div>
            <Button
              size="sm"
              className="w-full"
              onClick={() => navigateToCoord(parseFloat(revLat), parseFloat(revLng))}
            >
              <Navigation className="mr-2 h-3.5 w-3.5" /> Navigate here
            </Button>
          </Card>
        ) : revLat &&
          revLng &&
          !Number.isNaN(parseFloat(revLat)) &&
          !Number.isNaN(parseFloat(revLng)) ? (
          <Card className="border-border/60 bg-card/70 p-3 text-sm space-y-2">
            <div className="font-medium">Off-grid coordinate</div>
            <div className="text-xs text-muted-foreground">
              {parseFloat(revLat).toFixed(5)}, {parseFloat(revLng).toFixed(5)} — outside the admin
              grid, but still navigable.
            </div>
            <Button
              size="sm"
              className="w-full"
              onClick={() => navigateToCoord(parseFloat(revLat), parseFloat(revLng))}
            >
              <Navigation className="mr-2 h-3.5 w-3.5" /> Navigate here
            </Button>
          </Card>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Tip: try {CAMPUS_CENTER[0].toFixed(4)}, {CAMPUS_CENTER[1].toFixed(4)}
        </p>
      </TabsContent>
    </Tabs>
  );

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
      {/* Header */}
      <header className="relative z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 bg-background/70 px-3 py-2.5 backdrop-blur-xl sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-md">
            <Grid3x3 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight">GeoGrid Campus</h1>
            <p className="truncate text-[11px] text-muted-foreground">
              Smart grid navigation & geocoding
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={toggleTheme}
            title="Toggle theme"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button
            size="icon"
            variant={isAdmin ? "default" : "ghost"}
            className="h-8 w-8"
            onClick={toggleAdmin}
            title="Admin mode"
          >
            <Shield className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant={showGrid ? "default" : "outline"}
            onClick={() => setShowGrid((s) => !s)}
          >
            <Grid3x3 className="h-4 w-4" /> <span className="hidden sm:inline">Grid</span>
          </Button>
          {isAdmin && (
            <>
              <a
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
              >
                <Pencil className="h-3.5 w-3.5" />{" "}
                <span className="hidden sm:inline">Admin console</span>
              </a>
            </>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Desktop sidebar */}
        {!isMobile && (
          <aside className="hidden w-full overflow-y-auto border-r border-border/60 bg-sidebar/70 backdrop-blur-xl lg:block lg:w-[380px]">
            {Panel}
          </aside>
        )}

        {/* Map */}
        <main className="relative min-h-0 flex-1">
          <ClientOnly
            fallback={
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading map…
              </div>
            }
          >
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading map…
                </div>
              }
            >
              <CampusMap
                showGrid={showGrid}
                basemap={basemap}
                grids={GRIDS}
                buildings={BUILDINGS}
                center={CAMPUS_CENTER}
                theme={theme}
                selectedBuilding={selectedBuilding}
                userLocation={userLocation}
                route={routeInfo?.coords ?? null}
                drawMode="none"
                drawnFeatures={published.features}
                pendingDraw={[]}
                onMapClick={onMapClick}
                onGridClick={(g) => {
                  setSelectedGrid(g);
                  setSelectedBuilding(null);
                }}
                onBuildingClick={(b) => {
                  setSelectedBuilding(b);
                  setSelectedGrid(GRIDS.find((g) => g.id === b.gridId) ?? null);
                }}
              />
            </Suspense>
          </ClientOnly>

          <BasemapPicker value={basemap} onChange={setBasemap} floating />

          {/* Off-grid / on-grid status chip (top-left of map) */}
          {userLocation &&
            (() => {
              const g = findGridByCoord(userLocation[0], userLocation[1]);
              let nearest: { geocode: string; dist: number } | null = null;
              if (!g) {
                let best = Infinity;
                let bestG = GRIDS[0];
                for (const gr of GRIDS) {
                  const d = haversine(userLocation, [gr.centerLat, gr.centerLng]);
                  if (d < best) {
                    best = d;
                    bestG = gr;
                  }
                }
                nearest = { geocode: bestG.geocode, dist: best };
              }
              return (
                <div className="pointer-events-none absolute left-3 top-3 z-[900] max-w-[70%]">
                  <div
                    className={`pointer-events-auto inline-flex flex-col gap-0.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-xl ${
                      g
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${g ? "bg-emerald-500" : "bg-amber-500"}`}
                      />
                      {g ? `On grid · ${g.geocode}` : "Off-grid"}
                    </span>
                    <span className="text-[10px] opacity-80 tabular-nums">
                      {userLocation[0].toFixed(5)}, {userLocation[1].toFixed(5)}
                      {nearest && ` · ~${fmtDistance(nearest.dist)} to ${nearest.geocode}`}
                    </span>
                  </div>
                </div>
              );
            })()}

          {/* Floating ETA pill */}
          {routeInfo && destination && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-[1000] w-[min(95%,420px)] -translate-x-1/2 px-2">
              <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-border/60 bg-card/85 px-3 py-2 shadow-lg backdrop-blur-xl">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary">
                  {routeInfo.steps[0] ? (
                    <StepIcon icon={routeInfo.steps[0].icon} />
                  ) : (
                    <Navigation className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1 text-xs">
                  <div className="truncate font-semibold tabular-nums">
                    {fmtDuration(remaining)}{" "}
                    <span className="text-muted-foreground">
                      · {fmtDistance(routeInfo.distance)}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {routeInfo.steps[0]?.instruction ?? destination.name}
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0"
                  onClick={clearRoute}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* Tapped-pin action card (Google-style) */}
          {tappedPin && !routeInfo && (
            <div className="pointer-events-none absolute inset-x-0 bottom-20 z-[1100] flex justify-center px-3 lg:bottom-6">
              <Card className="pointer-events-auto w-full max-w-sm border-border/60 bg-card/90 p-3 shadow-xl backdrop-blur-xl">
                <div className="flex items-start gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium">
                      {tappedPin.geocode ? `Dropped pin · ${tappedPin.geocode}` : "Dropped pin"}
                    </div>
                    <div className="truncate text-xs text-muted-foreground tabular-nums">
                      {tappedPin.lat.toFixed(5)}, {tappedPin.lng.toFixed(5)}
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0"
                    onClick={() => setTappedPin(null)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button variant="outline" size="sm" onClick={() => setTappedPin(null)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const p = tappedPin;
                      setTappedPin(null);
                      navigateToCoord(p.lat, p.lng);
                    }}
                  >
                    <Navigation className="h-4 w-4" /> Directions
                  </Button>
                </div>
              </Card>
            </div>
          )}

          {/* Mobile bottom sheet trigger */}
          {isMobile && (
            <div className="safe-bottom pointer-events-none fixed inset-x-0 bottom-2 z-[1200] flex justify-center p-3">
              <Sheet open={mobilePanel} onOpenChange={setMobilePanel}>
                <SheetTrigger asChild>
                  <Button className="pointer-events-auto h-12 w-full max-w-md rounded-2xl shadow-2xl ring-1 ring-border/60">
                    <Navigation className="h-4 w-4" /> Open navigator
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="bottom"
                  className="z-[2000] h-[82vh] overflow-y-auto rounded-t-3xl bg-background/95 p-0 backdrop-blur-xl"
                >
                  <VisuallyHidden>
                    <SheetTitle>Navigator</SheetTitle>
                    <SheetDescription>
                      Search, navigate, view history and reverse geocode.
                    </SheetDescription>
                  </VisuallyHidden>
                  <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-muted-foreground/30" />
                  <div className="pb-6">{Panel}</div>
                </SheetContent>
              </Sheet>
            </div>
          )}
        </main>
      </div>

      {/* Review dialog */}
      <Dialog open={!!reviewFor} onOpenChange={(o) => !o && setReviewFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>How was your trip to {reviewFor?.name}?</DialogTitle>
            <DialogDescription className="text-xs">
              Your feedback helps improve routing accuracy and recommendations.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-center gap-1 py-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => setReviewRating(n)} className="p-1">
                <Star
                  className={`h-7 w-7 transition ${n <= reviewRating ? "fill-primary text-primary" : "text-muted-foreground/40"}`}
                />
              </button>
            ))}
          </div>
          <Textarea
            placeholder="Anything we should know? (optional)"
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            rows={3}
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setReviewFor(null)}>
              Skip
            </Button>
            <Button onClick={submitReview}>Submit review</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- helpers ---------------- */

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="rounded-lg bg-background/40 p-2 text-center">
      <div className="mx-auto flex justify-center text-primary">{icon}</div>
      <div className="mt-1 truncate text-sm font-semibold tabular-nums">{value}</div>
      <div className="text-[10px] text-muted-foreground">{label}</div>
    </div>
  );
}

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

function groupHistory(items: HistoryEntry[]): [string, HistoryEntry[]][] {
  const today: HistoryEntry[] = [];
  const yesterday: HistoryEntry[] = [];
  const week: HistoryEntry[] = [];
  const older: HistoryEntry[] = [];
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const e of items) {
    const diff = startOfDay - new Date(e.ts).setHours(0, 0, 0, 0);
    if (diff <= 0) today.push(e);
    else if (diff <= 86400_000) yesterday.push(e);
    else if (diff <= 7 * 86400_000) week.push(e);
    else older.push(e);
  }
  const out: [string, HistoryEntry[]][] = [];
  if (today.length) out.push(["Today", today]);
  if (yesterday.length) out.push(["Yesterday", yesterday]);
  if (week.length) out.push(["This week", week]);
  if (older.length) out.push(["Earlier", older]);
  return out;
}
