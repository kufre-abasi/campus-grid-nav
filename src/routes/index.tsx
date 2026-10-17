import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { parseQuery, scoreFields } from "@/lib/nl-search";
import type { PublishedRoom } from "@/lib/published-campus";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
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
import { type Building, type Grid } from "@/lib/campus-data";
import { usePublishedCampus } from "@/lib/published-campus";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTheme } from "@/lib/theme";
import { useAdmin } from "@/lib/admin";
import { toast } from "sonner";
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
  Copy,
  Share2,
  ChevronUp,
  Layers,
  Building2,
  Compass,
  Check,
  PanelLeft,
  PanelLeftClose,
} from "lucide-react";

import BasemapPicker from "@/components/BasemapPicker";
import MapLegend from "@/components/MapLegend";
import { type BasemapId } from "@/lib/basemaps";

const CampusMap = lazy(() => import("@/components/CampusMap"));

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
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

function StepIcon({ icon, className = "h-4 w-4" }: { icon: Step["icon"]; className?: string }) {
  switch (icon) {
    case "left":
      return <CornerUpLeft className={className} />;
    case "right":
      return <CornerUpRight className={className} />;
    case "slight-left":
      return <ArrowUpLeft className={className} />;
    case "slight-right":
      return <ArrowUpRight className={className} />;
    case "uturn":
      return <CornerUpLeft className={className} />;
    case "arrive":
      return <Flag className={className} />;
    case "depart":
      return <Navigation className={className} />;
    default:
      return <ArrowUp className={className} />;
  }
}

/* ---------------- main component ---------------- */

function Index() {
  const { theme, toggle: toggleTheme } = useTheme();
  const { isAdmin, toggle: toggleAdmin } = useAdmin();
  const isMobile = useIsMobile();
  const published = usePublishedCampus();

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
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [selectedGrid, setSelectedGrid] = useState<Grid | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<PublishedRoom | null>(null);

  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [destination, setDestination] = useState<Building | null>(null);
  const [profile, setProfile] = useState<RouteProfile>("foot");

  const [focusTarget, setFocusTarget] = useState<[number, number] | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  const [revLat, setRevLat] = useState("");
  const [revLng, setRevLng] = useState("");
  const [revResult, setRevResult] = useState<Grid | null>(null);

  const [geoError, setGeoError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [saved, setSaved] = useState<SavedRoute[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [tripStart, setTripStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<"search" | "history" | "reverse">("search");

  const [reviewFor, setReviewFor] = useState<Building | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [showSteps, setShowSteps] = useState(false);

  const [tappedPin, setTappedPin] = useState<{ lat: number; lng: number; geocode?: string } | null>(
    null,
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showLegend, setShowLegend] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { office: officeParam } = Route.useSearch();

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

  // Request location on first load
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

  function triggerMapFocus(coord: [number, number]) {
    setFocusTarget(coord);
    setFocusTrigger((n) => n + 1);
  }

  function selectRoom(room: PublishedRoom) {
    setSelectedRoom(room);
    setTappedPin(null);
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
    if (lat != null && lng != null) {
      triggerMapFocus([lat, lng]);
    }
  }

  function selectBuilding(b: Building) {
    setSelectedRoom(null);
    setSelectedBuilding(b);
    setSelectedGrid(GRIDS.find((g) => g.id === b.gridId) ?? null);
    setTappedPin(null);
    triggerMapFocus([b.lat, b.lng]);
  }

  // Deep link from an office detail page: /?office=<id>
  useEffect(() => {
    if (!officeParam) return;
    const room = ROOMS.find((r) => r.id === officeParam);
    if (room) {
      selectRoom(room);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officeParam, ROOMS, BUILDINGS]);

  // Destination for current selection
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

  // Offices inside currently selected building
  const officesInBuilding = useMemo(() => {
    if (!selectedBuilding) return [];
    return ROOMS.filter((r) => r.buildingId === selectedBuilding.id);
  }, [selectedBuilding, ROOMS]);

  // Quick categories derived from campus dataset
  const categories = useMemo(() => {
    const set = new Set<string>();
    BUILDINGS.forEach((b) => {
      if (b.category) set.add(b.category);
    });
    return Array.from(set).slice(0, 6);
  }, [BUILDINGS]);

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
    toast.success("History cleared");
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
    toast.success(`Saved route to ${destination.name}`);
  }

  function removeSaved(id: string) {
    setSaved((prev) => {
      const next = prev.filter((s) => s.id !== id);
      persist(SAVED_KEY, next);
      return next;
    });
    toast.info("Route removed from saved");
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
    toast.success("Thank you for your review!");
    setReviewFor(null);
    setReviewRating(5);
    setReviewComment("");
  }

  // Search Results
  const results = useMemo(() => {
    const q = query.trim();
    if (!q && !selectedCategory) return [];

    if (selectedCategory && !q) {
      const b = BUILDINGS.filter(
        (x) => x.category.toLowerCase() === selectedCategory.toLowerCase(),
      );
      return b.map((x) => ({ kind: "building" as const, item: x }));
    }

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
  }, [query, selectedCategory, BUILDINGS, GRIDS, ROOMS]);

  function detectLocation(): Promise<[number, number] | null> {
    setGeoError(null);
    setIsLocating(true);
    return new Promise((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setGeoError("Geolocation unsupported on this device.");
        setIsLocating(false);
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc: [number, number] = [pos.coords.latitude, pos.coords.longitude];
          setUserLocation(loc);
          setIsLocating(false);
          resolve(loc);
        },
        () => {
          setGeoError(
            "Location permission denied. Tap map to drop a pin or enable device location.",
          );
          setIsLocating(false);
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000 },
      );
    });
  }

  async function handleLocateMe() {
    const loc = await detectLocation();
    if (loc) {
      triggerMapFocus(loc);
      toast.success("Centered on your current location");
    } else {
      triggerMapFocus(CAMPUS_CENTER);
      toast.info("Centered on campus center");
    }
  }

  async function navigateTo(b: Building, prof: RouteProfile = profile) {
    setSelectedBuilding(b);
    setSelectedGrid(GRIDS.find((g) => g.id === b.gridId) ?? null);
    setDestination(b);
    setProfile(prof);
    setIsSearchFocused(false);
    setMobileDrawerOpen(false);

    let origin = userLocation;
    if (!origin) origin = await detectLocation();
    if (!origin) {
      setGeoError("Cannot start route without location. Allow location access and try again.");
      toast.error("Location needed to start navigation");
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
    toast.success(`Navigation started to ${b.name}`);
  }

  async function navigateToCoord(lat: number, lng: number, prof: RouteProfile = profile) {
    const grid = findGridByCoord(lat, lng);
    const pseudo: Building = {
      id: `pin-${Date.now()}`,
      name: grid ? `Pin in ${grid.geocode}` : `Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      category: grid ? "Campus Pin" : "Off-grid Pin",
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
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      toast.error("Enter valid numeric coordinates");
      return;
    }
    const result = findGridByCoord(lat, lng);
    setRevResult(result);
    triggerMapFocus([lat, lng]);
  }

  function onMapClick(lat: number, lng: number) {
    const grid = findGridByCoord(lat, lng);
    setSelectedBuilding(null);
    setSelectedRoom(null);
    setSelectedGrid(grid);
    setTappedPin({ lat, lng, geocode: grid?.geocode });
  }

  function copyGeocode(code: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      toast.success(`Copied geocode ${code} to clipboard`);
    }
  }

  function shareTarget() {
    const name = selectedRoom?.name ?? selectedBuilding?.name ?? "Campus Location";
    const geocode = selectedGrid?.geocode ?? "";
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    if (typeof navigator !== "undefined" && navigator.share) {
      navigator
        .share({
          title: `GeoGrid Campus — ${name}`,
          text: `Check out ${name} [${geocode}] on GeoGrid Campus`,
          url: shareUrl,
        })
        .catch(() => {});
    } else {
      navigator.clipboard.writeText(shareUrl);
      toast.success("Link copied to clipboard");
    }
  }

  // Live ETA computations
  const elapsed = tripStart ? (now - tripStart) / 1000 : 0;
  const remaining = routeInfo ? Math.max(0, routeInfo.duration - elapsed) : 0;
  const progress =
    routeInfo && routeInfo.duration > 0 ? Math.min(100, (elapsed / routeInfo.duration) * 100) : 0;
  const arrival = routeInfo ? new Date(Date.now() + remaining * 1000) : null;

  // Selected place distance from user
  const distanceToSelection = useMemo(() => {
    if (!userLocation || !selectedTarget) return null;
    return haversine(userLocation, [selectedTarget.lat, selectedTarget.lng]);
  }, [userLocation, selectedTarget]);

  // Selected place distance to tapped pin
  const distanceToPin = useMemo(() => {
    if (!userLocation || !tappedPin) return null;
    return haversine(userLocation, [tappedPin.lat, tappedPin.lng]);
  }, [userLocation, tappedPin]);

  // On-grid / Off-grid user status
  const userGridStatus = useMemo(() => {
    if (!userLocation) return null;
    const g = findGridByCoord(userLocation[0], userLocation[1]);
    if (g) return { onGrid: true, geocode: g.geocode, nearestDist: 0 };
    let bestDist = Infinity;
    let bestGeocode = GRIDS[0]?.geocode ?? "grid";
    for (const gr of GRIDS) {
      const d = haversine(userLocation, [gr.centerLat, gr.centerLng]);
      if (d < bestDist) {
        bestDist = d;
        bestGeocode = gr.geocode;
      }
    }
    return { onGrid: false, geocode: bestGeocode, nearestDist: bestDist };
  }, [userLocation, GRIDS]);

  /* ---------------- Common Panel content for Desktop & Mobile Sheet ---------------- */

  const ActivityTabContent = (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Your Activity
        </Label>
        {history.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs text-muted-foreground hover:text-foreground"
            onClick={clearHistory}
          >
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

      {/* Saved list */}
      {saved.length > 0 && (
        <div className="space-y-1.5 pt-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Saved destinations ({saved.length})
          </div>
          <div className="space-y-1.5">
            {saved.map((s) => {
              const b = BUILDINGS.find((x) => x.id === s.destId);
              return (
                <Card
                  key={s.id}
                  className="flex items-center justify-between gap-2 border-border/60 bg-card/75 p-2.5 transition hover:border-primary/50"
                >
                  <button
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    onClick={() => {
                      if (b) {
                        selectBuilding(b);
                        navigateTo(b, s.profile);
                      }
                    }}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Bookmark className="h-4 w-4 fill-primary" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{s.destName}</div>
                      <div className="text-[11px] text-muted-foreground capitalize">
                        {s.profile} route
                      </div>
                    </div>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => removeSaved(s.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* History groups */}
      {history.length === 0 ? (
        <Card className="border-dashed border-border/60 bg-card/40 p-6 text-center text-xs text-muted-foreground">
          No history yet. Places you navigate to will appear here for 1-tap return.
        </Card>
      ) : (
        <div className="space-y-3 pt-2">
          {groupHistory(history).map(([label, items]) => (
            <div key={label}>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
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
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        onClick={() => {
                          if (b) {
                            selectBuilding(b);
                            navigateTo(b);
                          }
                        }}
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
    </div>
  );

  const ReverseTabContent = (
    <div className="space-y-3 p-3">
      <div>
        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Reverse Geocoding
        </Label>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Convert numeric GPS coordinates into a smart grid address on campus.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-[11px] text-muted-foreground">Latitude</Label>
          <Input
            placeholder="e.g. 5.0407"
            value={revLat}
            onChange={(e) => setRevLat(e.target.value)}
            className="mt-1 bg-secondary/40 border-border/60"
          />
        </div>
        <div>
          <Label className="text-[11px] text-muted-foreground">Longitude</Label>
          <Input
            placeholder="e.g. 7.9768"
            value={revLng}
            onChange={(e) => setRevLng(e.target.value)}
            className="mt-1 bg-secondary/40 border-border/60"
          />
        </div>
      </div>

      <Button className="w-full" onClick={reverseLookup}>
        <Crosshair className="mr-2 h-4 w-4" /> Lookup Grid Cell
      </Button>

      {revResult ? (
        <Card className="border-border/60 bg-card/80 p-3.5 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
              Matched Grid Cell
            </span>
            <Badge variant="outline" className="font-mono text-xs">
              Row {revResult.row + 1}, Col {revResult.col + 1}
            </Badge>
          </div>
          <div className="text-lg font-bold tracking-tight">{revResult.geocode}</div>
          <div className="text-xs text-muted-foreground">
            Center: {revResult.centerLat.toFixed(6)}, {revResult.centerLng.toFixed(6)}
          </div>
          <Button
            size="sm"
            className="w-full"
            onClick={() => navigateToCoord(parseFloat(revLat), parseFloat(revLng))}
          >
            <Navigation className="mr-2 h-4 w-4" /> Navigate to this cell
          </Button>
        </Card>
      ) : revLat && revLng && !Number.isNaN(parseFloat(revLat)) && !Number.isNaN(parseFloat(revLng)) ? (
        <Card className="border-border/60 bg-card/80 p-3.5 space-y-2 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-500">
            Off-Grid Coordinate
          </div>
          <div className="text-xs text-muted-foreground">
            {parseFloat(revLat).toFixed(5)}, {parseFloat(revLng).toFixed(5)} — lies outside the active
            campus grid boundaries, but directions can still be routed.
          </div>
          <Button
            size="sm"
            className="w-full"
            onClick={() => navigateToCoord(parseFloat(revLat), parseFloat(revLng))}
          >
            <Navigation className="mr-2 h-4 w-4" /> Navigate to coordinates
          </Button>
        </Card>
      ) : null}

      <div className="rounded-lg bg-secondary/30 p-2.5 text-xs text-muted-foreground">
        💡 <span className="font-medium">Tip:</span> Try campus center:{" "}
        <button
          type="button"
          className="text-primary underline"
          onClick={() => {
            setRevLat(CAMPUS_CENTER[0].toFixed(6));
            setRevLng(CAMPUS_CENTER[1].toFixed(6));
          }}
        >
          {CAMPUS_CENTER[0].toFixed(4)}, {CAMPUS_CENTER[1].toFixed(4)}
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-background text-foreground">
      {/* ---------------- Desktop Header (lg: only) ---------------- */}
      <header className="hidden lg:grid relative z-30 grid-cols-[minmax(0,1fr)_auto] items-center gap-3   px-4 py-2.5  transition-all">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-card/60 transition-colors"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? "Expand sidebar (⌘B)" : "Collapse sidebar (⌘B)"}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <PanelLeft className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>

          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-sm">
            <Grid3x3 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight">GeoGrid Campus</h1>
            <p className="truncate text-[11px] text-muted-foreground">
              Smart grid navigation & geocoding
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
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
            <Grid3x3 className="h-4 w-4 mr-1.5" />
            <span>Grid {showGrid ? "On" : "Off"}</span>
          </Button>
          {isAdmin && (
            <a
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Admin console</span>
            </a>
          )}
        </div>
      </header> 
      {/* bg-background/25 border-b border-border/25 backdrop-blur-md */}

      {/* ---------------- Main Layout: Full Bleed Map + Floating UI ---------------- */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Sidebar (lg: screens) */}
        <aside
          className={`hidden lg:flex flex-col border-r border-border/40 bg-sidebar/70 backdrop-blur-xl z-20 overflow-hidden transition-[width] duration-300 ease-in-out ${
            sidebarCollapsed ? "w-0 border-r-0" : "w-[400px]"
          }`}
        >
          <div className="w-[400px] flex h-full flex-col">
            <Tabs
              value={mobileTab}
              onValueChange={(v) => setMobileTab(v as any)}
              className="flex h-full flex-col"
            >
              <div className="flex items-center gap-1.5 p-3 pb-2 border-b border-border/50">
                <TabsList className="grid flex-1 grid-cols-3 bg-secondary/60">
                  <TabsTrigger value="search" className="gap-1.5 text-xs">
                    <Search className="h-3.5 w-3.5" /> Explore
                  </TabsTrigger>
                  <TabsTrigger value="history" className="gap-1.5 text-xs">
                    <Bookmark className="h-3.5 w-3.5" /> Saved
                  </TabsTrigger>
                  <TabsTrigger value="reverse" className="gap-1.5 text-xs">
                    <Compass className="h-3.5 w-3.5" /> Grid Cell
                  </TabsTrigger>
                </TabsList>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => setSidebarCollapsed(true)}
                  title="Collapse sidebar (⌘B)"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </Button>
              </div>

            <div className="flex-1 overflow-y-auto">
              <TabsContent value="search" className="m-0 p-3 space-y-3">
                {/* Search input in desktop sidebar */}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder='Search buildings, "Dean office", geocode...'
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      if (selectedCategory) setSelectedCategory(null);
                    }}
                    className="pl-9 pr-8 bg-secondary/40 border-border/60 focus-visible:ring-primary"
                  />
                  {query && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 text-muted-foreground"
                      onClick={() => setQuery("")}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>

                {/* Category tags */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  <Button
                    size="sm"
                    variant={!selectedCategory && !query ? "default" : "outline"}
                    className="h-7 text-xs rounded-full shrink-0 px-2.5"
                    onClick={() => {
                      setSelectedCategory(null);
                      setQuery("");
                    }}
                  >
                    All
                  </Button>
                  {categories.map((cat) => (
                    <Button
                      key={cat}
                      size="sm"
                      variant={selectedCategory === cat ? "default" : "outline"}
                      className="h-7 text-xs rounded-full shrink-0 px-2.5"
                      onClick={() => {
                        setSelectedCategory(selectedCategory === cat ? null : cat);
                        setQuery("");
                      }}
                    >
                      {cat}
                    </Button>
                  ))}
                </div>

                {/* Active Selection or Route in Desktop sidebar */}
                {selectedTarget && !routeInfo && (
                  <Card className="p-3.5 space-y-3 border-primary/30 bg-primary/5 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                          Selected Place
                        </div>
                        <div className="text-base font-semibold tracking-tight">
                          {selectedTarget.name}
                        </div>
                        <div className="text-xs text-muted-foreground">{selectedTarget.category}</div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setSelectedBuilding(null);
                          setSelectedRoom(null);
                        }}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {selectedGrid && (
                        <button
                          type="button"
                          onClick={() => copyGeocode(selectedGrid.geocode)}
                          className="inline-flex items-center gap-1 rounded-md bg-secondary/80 px-2 py-1 font-mono text-[11px] hover:bg-secondary"
                          title="Click to copy geocode"
                        >
                          <Grid3x3 className="h-3 w-3 text-primary" /> {selectedGrid.geocode}
                          <Copy className="h-2.5 w-2.5 text-muted-foreground ml-0.5" />
                        </button>
                      )}
                      {distanceToSelection !== null && (
                        <span className="rounded-md bg-secondary/60 px-2 py-1 text-muted-foreground">
                          🚶 ~{fmtDistance(distanceToSelection)} away
                        </span>
                      )}
                    </div>

                    {selectedRoom && (
                      <Link
                        to="/offices/$officeId"
                        params={{ officeId: selectedRoom.id }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        View full office details <ChevronRight className="h-3 w-3" />
                      </Link>
                    )}

                    {/* Mode selection + Start */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {(["foot", "bike", "car"] as RouteProfile[]).map((p) => (
                        <Button
                          key={p}
                          size="sm"
                          variant={profile === p ? "default" : "outline"}
                          className="h-8 text-xs"
                          onClick={() => setProfile(p)}
                        >
                          {p === "foot" ? "🚶 Walk" : p === "bike" ? "🚲 Bike" : "🚗 Drive"}
                        </Button>
                      ))}
                    </div>

                    <Button
                      className="w-full h-10 font-semibold shadow-md"
                      onClick={() => navigateTo(selectedTarget)}
                    >
                      <Navigation className="mr-2 h-4 w-4" /> Start Directions
                    </Button>
                  </Card>
                )}

                {/* Search Results list */}
                {results.length > 0 && !selectedTarget && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {results.length} result{results.length === 1 ? "" : "s"}
                    </div>
                    {results.map((r, i) => (
                      <Card
                        key={i}
                        className="cursor-pointer border-border/60 bg-card/70 p-2.5 transition hover:border-primary/50 hover:bg-card/90"
                        onClick={() => {
                          if (r.kind === "building") selectBuilding(r.item);
                          else if (r.kind === "room") selectRoom(r.item);
                          else {
                            setSelectedGrid(r.item);
                            setSelectedBuilding(null);
                            setSelectedRoom(null);
                            triggerMapFocus([r.item.centerLat, r.item.centerLng]);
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
                                  ? [
                                      r.item.buildingName,
                                      r.item.floor && `Floor ${r.item.floor}`,
                                      r.item.department,
                                      r.item.geocode,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")
                                  : `Row ${r.item.row + 1}, Col ${r.item.col + 1}`}
                            </div>
                          </div>
                          <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
                        </div>
                      </Card>
                    ))}
                  </div>
                )}

                {/* Active Route in Desktop */}
                {routeInfo && destination && (
                  <Card className="p-3.5 space-y-3 border-border/60 bg-gradient-to-br from-card/90 to-secondary/30 shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase font-semibold tracking-wider text-muted-foreground">
                          Navigating to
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

                    <div className="space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-background/50">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-1000"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-muted-foreground">
                        <span>{Math.round(progress)}% complete</span>
                        <span className="capitalize">{routeInfo.profile} mode</span>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => setShowSteps((s) => !s)}
                      >
                        <ListChecks className="h-3.5 w-3.5 mr-1" /> Steps ({routeInfo.steps.length})
                      </Button>
                      <Button size="sm" variant="outline" onClick={saveCurrentRoute}>
                        <Bookmark className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" onClick={finishTrip}>
                        <Flag className="h-3.5 w-3.5 mr-1" /> Arrived
                      </Button>
                    </div>

                    {showSteps && (
                      <div className="max-h-60 space-y-1 overflow-y-auto rounded-md border border-border/60 bg-background/50 p-2">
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
              </TabsContent>

              <TabsContent value="history" className="m-0">
                {ActivityTabContent}
              </TabsContent>

              <TabsContent value="reverse" className="m-0">
                {ReverseTabContent}
              </TabsContent>
            </div>
          </Tabs>
        </div>
      </aside>

        {/* ---------------- Map Container ---------------- */}
        <main className="relative min-h-0 flex-1 w-full h-full">
          {/* Floating Expand Sidebar Button (when collapsed on desktop) */}
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="hidden lg:flex absolute top-4 left-4 z-[500] items-center gap-2 rounded-xl border border-border/60 bg-card/90 px-3 py-2 text-xs font-medium text-foreground shadow-xl backdrop-blur-xl transition hover:bg-card hover:scale-[1.02] active:scale-95 animate-in fade-in slide-in-from-left-3 duration-200"
              title="Expand sidebar (⌘B)"
              aria-label="Expand sidebar"
            >
              <PanelLeft className="h-4 w-4 text-primary" />
              <span>Explore</span>
              <kbd className="ml-1 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground border border-border/50">⌘B</kbd>
            </button>
          )}

          <ClientOnly
            fallback={
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading campus map…
              </div>
            }
          >
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading campus map…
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
                tappedPin={tappedPin}
                userLocation={userLocation}
                route={routeInfo?.coords ?? null}
                drawMode="none"
                drawnFeatures={published.features}
                pendingDraw={[]}
                hideRecenter={true}
                focusTarget={focusTarget}
                focusTrigger={focusTrigger}
                onMapClick={onMapClick}
                onGridClick={(g) => {
                  setSelectedGrid(g);
                  setSelectedBuilding(null);
                  setSelectedRoom(null);
                  setTappedPin({ lat: g.centerLat, lng: g.centerLng, geocode: g.geocode });
                }}
                onBuildingClick={(b) => selectBuilding(b)}
              />
            </Suspense>
          </ClientOnly>

          {/* ---------------- Mobile Floating Top Island & Search Bar ---------------- */}
          <div className="lg:hidden absolute inset-x-0 top-0 z-[1000] p-3 safe-top pointer-events-none">
            <div className="mx-auto max-w-md space-y-2 pointer-events-auto">
              {/* Floating Search Bar */}
              <div className="flex items-center gap-2 rounded-2xl border border-border/70 bg-card/90 px-3 py-2 shadow-2xl backdrop-blur-2xl transition-all">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-sm">
                  <Grid3x3 className="h-4 w-4" />
                </div>

                <div className="relative min-w-0 flex-1">
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setIsSearchFocused(true);
                      if (selectedCategory) setSelectedCategory(null);
                    }}
                    onFocus={() => setIsSearchFocused(true)}
                    placeholder='Search campus, "Bursary", A4...'
                    className="w-full bg-transparent text-sm placeholder:text-muted-foreground focus:outline-none"
                  />
                </div>

                {query ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setQuery("");
                      setIsSearchFocused(false);
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                    onClick={toggleTheme}
                    title="Toggle Theme"
                  >
                    {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  </Button>
                )}

                <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
                  <SheetTrigger asChild>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                      title="More Options & History"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side="bottom"
                    className="z-[9999] h-[75vh] max-h-[85vh] flex flex-col rounded-t-[32px] border-t border-border/80 bg-background/98 p-0 backdrop-blur-2xl safe-bottom overflow-hidden shadow-2xl"
                  >
                    <VisuallyHidden>
                      <SheetTitle>Campus Menu</SheetTitle>
                      <SheetDescription>Saved places, history and reverse geocoding</SheetDescription>
                    </VisuallyHidden>
                    <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-muted-foreground/30 shrink-0" />
                    <div className="p-3 flex-1 flex flex-col min-h-0">
                      <Tabs
                        value={mobileTab}
                        onValueChange={(v) => setMobileTab(v as any)}
                        className="flex-1 flex flex-col min-h-0"
                      >
                        <TabsList className="grid w-full grid-cols-2 bg-secondary/60 shrink-0">
                          <TabsTrigger value="history" className="text-xs gap-1.5">
                            <History className="h-3.5 w-3.5" /> Activity & Saved
                          </TabsTrigger>
                          <TabsTrigger value="reverse" className="text-xs gap-1.5">
                            <Compass className="h-3.5 w-3.5" /> Coordinate Lookup
                          </TabsTrigger>
                        </TabsList>
                        <div className="flex-1 overflow-y-auto mt-2 min-h-0">
                          <TabsContent value="history" className="m-0">
                            {ActivityTabContent}
                          </TabsContent>
                          <TabsContent value="reverse" className="m-0">
                            {ReverseTabContent}
                          </TabsContent>
                        </div>
                      </Tabs>
                    </div>
                  </SheetContent>
                </Sheet>
              </div>

              {/* Horizontal Scroll Category Chips (Google Maps style) */}
              <div className="flex items-center gap-1.5 overflow-x-auto px-0.5 no-scrollbar pointer-events-auto">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory(null);
                    setQuery("");
                    setIsSearchFocused(false);
                  }}
                  className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur-xl transition active:scale-95 ${
                    !selectedCategory && !query
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/60 bg-card/85 text-foreground hover:bg-card"
                  }`}
                >
                  All Places
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(selectedCategory === cat ? null : cat);
                      setQuery("");
                      setIsSearchFocused(true);
                    }}
                    className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur-xl transition active:scale-95 ${
                      selectedCategory === cat
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/60 bg-card/85 text-foreground hover:bg-card"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Mobile Search Results Overlay Dropdown */}
              {isSearchFocused && (query || selectedCategory) && (
                <Card className="max-h-[60vh] overflow-y-auto rounded-2xl border-border/70 bg-card/95 p-2 shadow-2xl backdrop-blur-2xl space-y-1">
                  <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <span>
                      {results.length} match{results.length === 1 ? "" : "es"}
                    </span>
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => setIsSearchFocused(false)}
                    >
                      Hide
                    </button>
                  </div>
                  {results.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      No matching places found. Try another term or geocode.
                    </div>
                  ) : (
                    results.map((r, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2.5 rounded-xl p-2.5 transition active:bg-secondary/70 hover:bg-secondary/40 cursor-pointer"
                        onClick={() => {
                          setIsSearchFocused(false);
                          if (r.kind === "building") selectBuilding(r.item);
                          else if (r.kind === "room") selectRoom(r.item);
                          else {
                            setSelectedGrid(r.item);
                            setSelectedBuilding(null);
                            setSelectedRoom(null);
                            triggerMapFocus([r.item.centerLat, r.item.centerLng]);
                          }
                        }}
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                          {r.kind === "room" ? (
                            <Building2 className="h-4 w-4" />
                          ) : (
                            <MapPin className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">
                            {r.kind === "grid" ? r.item.geocode : r.item.name}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {r.kind === "building"
                              ? `${r.item.category} · ${GRIDS.find((g) => g.id === r.item.gridId)?.geocode ?? "—"}`
                              : r.kind === "room"
                                ? [
                                    r.item.buildingName,
                                    r.item.floor && `Floor ${r.item.floor}`,
                                    r.item.geocode,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")
                                : `Cell Row ${r.item.row + 1}, Col ${r.item.col + 1}`}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />
                      </div>
                    ))
                  )}
                </Card>
              )}
            </div>
          </div>

          {/* ---------------- Floating Controls Cluster (Right Side) ---------------- */}
          <div className="absolute right-3.5 top-20 lg:top-4 z-[900] flex flex-col items-center gap-2">
            {/* Basemap Switcher */}
            <BasemapPicker
              value={basemap}
              onChange={setBasemap}
              iconOnly={true}
              buttonClassName="grid h-11 w-11 place-items-center rounded-full border border-border/70 bg-card/90 text-foreground shadow-lg backdrop-blur-xl transition hover:bg-card active:scale-95"
            />

            {/* Grid Toggle FAB */}
            <button
              type="button"
              onClick={() => setShowGrid((s) => !s)}
              className={`grid h-11 w-11 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition active:scale-95 ${
                showGrid
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border/70 bg-card/90 text-foreground hover:bg-card"
              }`}
              title="Toggle Grid Overlay"
              aria-label="Toggle Grid Overlay"
            >
              <Grid3x3 className="h-4 w-4" />
            </button>

            {/* Locate Me / Re-Center FAB */}
            <button
              type="button"
              onClick={handleLocateMe}
              className={`grid h-11 w-11 place-items-center rounded-full border border-border/70 bg-card/90 text-foreground shadow-lg backdrop-blur-xl transition hover:bg-card active:scale-95 ${
                isLocating ? "animate-pulse text-primary" : ""
              }`}
              title="Locate Me"
              aria-label="Locate Me"
            >
              <Crosshair className={`h-4 w-4 ${isLocating ? "animate-spin" : ""}`} />
            </button>
            {/* Map Legend FAB */}
            <button
              type="button"
              onClick={() => setShowLegend((s) => !s)}
              className={`grid h-11 w-11 place-items-center rounded-full border shadow-lg backdrop-blur-xl transition active:scale-95 ${
                showLegend
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border/70 bg-card/90 text-foreground hover:bg-card"
              }`}
              title="Map Legend & Symbols Guide"
              aria-label="Toggle Map Legend"
            >
              <Layers className="h-4 w-4" />
            </button>
          </div>

          {/* ---------------- Map Legend Overlay Card (Bottom-Left) ---------------- */}
          <div className="absolute left-3.5 bottom-28 lg:bottom-6 z-[600]">
            <MapLegend
              open={showLegend}
              onOpenChange={setShowLegend}
              theme={theme}
            />
          </div>

          {/* ---------------- Smart Grid Status Indicator (Top Left) ---------------- */}
          {userGridStatus && (
            <div className="pointer-events-none absolute left-3.5 top-20 lg:top-4 z-[900]">
              <div
                className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium shadow-md backdrop-blur-xl ${
                  userGridStatus.onGrid
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                    : "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    userGridStatus.onGrid ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                  }`}
                />
                <span>
                  {userGridStatus.onGrid
                    ? userGridStatus.geocode
                    : `Off-grid (~${fmtDistance(userGridStatus.nearestDist)} to ${userGridStatus.geocode})`}
                </span>
              </div>
            </div>
          )}

          {/* ---------------- Active Navigation Top Banner (Turn-by-Turn HUD) ---------------- */}
          {routeInfo && destination && (
            <div className="absolute inset-x-0 top-3 z-[1100] flex justify-center px-3 safe-top pointer-events-none">
              <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-primary/40 bg-card/95 p-3 shadow-2xl backdrop-blur-2xl">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-md">
                    {routeInfo.steps[0] ? (
                      <StepIcon icon={routeInfo.steps[0].icon} className="h-5 w-5" />
                    ) : ( 
                      <Navigation className="h-5 w-5" />
                    )} 
                  </div> 
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-primary">
                      {routeInfo.steps[0]?.distance
                        ? `In ${fmtDistance(routeInfo.steps[0].distance)}`
                        : "Current maneuver"}
                    </div>
                    <div className="truncate text-sm font-bold text-foreground">
                      {routeInfo.steps[0]?.instruction ?? `Proceed to ${destination.name}`}
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                    onClick={clearRoute}
                    title="End route"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- Active Navigation Bottom HUD Card ---------------- */}
          {routeInfo && destination && (
            <div className="absolute inset-x-0 bottom-0 z-[1200] flex justify-center p-3 safe-bottom pointer-events-none">
              <Card className="pointer-events-auto w-full max-w-md rounded-3xl border border-border/80 bg-card/95 p-4 shadow-2xl backdrop-blur-2xl space-y-3.5">
                {/* Stats Row: Big ETA */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-black tracking-tight tabular-nums text-foreground">
                      {fmtDuration(remaining)}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{fmtDistance(routeInfo.distance)}</span>
                      <span>·</span>
                      <span>ETA {arrival?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                  </div>

                  {/* Mode switcher pills */}
                  <div className="flex items-center rounded-xl bg-secondary/60 p-1">
                    {(["foot", "bike", "car"] as RouteProfile[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => destination && navigateTo(destination, p)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          profile === p
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {p === "foot" ? "Walk" : p === "bike" ? "Bike" : "Car"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-secondary/80">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-700"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>{Math.round(progress)}% completed</span>
                    <span>
                      {routeInfo.source === "osrm" ? "Live routing" : "Direct guide"}
                    </span>
                  </div>
                </div>

                {/* Turn by turn expandable list */}
                {showSteps && (
                  <div className="max-h-52 space-y-1 overflow-y-auto rounded-2xl border border-border/60 bg-secondary/30 p-2">
                    {routeInfo.steps.map((s, i) => (
                      <div key={i} className="flex items-start gap-2.5 rounded-lg p-2 text-xs">
                        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                          <StepIcon icon={s.icon} className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="leading-snug font-medium">{s.instruction}</div>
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

                {/* Actions: Steps, Save, Arrived */}
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 rounded-xl h-10 font-medium"
                    onClick={() => setShowSteps((s) => !s)}
                  >
                    <ListChecks className="mr-1.5 h-4 w-4" />
                    {showSteps ? "Hide Steps" : `Steps (${routeInfo.steps.length})`}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-xl h-10 px-3"
                    onClick={saveCurrentRoute}
                    title="Bookmark route"
                  >
                    <Bookmark className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1 rounded-xl h-10 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md"
                    onClick={finishTrip}
                  >
                    <Flag className="mr-1.5 h-4 w-4" /> Arrived
                  </Button>
                </div>
              </Card>
            </div>
          )}

          {/* ---------------- Place Detail Bottom Sheet (Halfway on mobile) ---------------- */}
          {selectedTarget && !routeInfo && (
            <div className="fixed inset-x-0 bottom-0 z-[2000] flex justify-center pointer-events-none">
              <div className="pointer-events-auto w-full max-w-lg h-[50vh] min-h-[380px] max-h-[82vh] lg:h-auto lg:max-w-md lg:mb-4 lg:rounded-3xl rounded-t-[32px] border-t border-x lg:border border-border/80 bg-card/95 backdrop-blur-2xl shadow-[0_-12px_45px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
                {/* Pull handle indicator */}
                <div className="mx-auto mt-3 mb-1.5 h-1.5 w-12 rounded-full bg-muted-foreground/35 shrink-0" />

                {/* Header: Title + Badges + Close */}
                <div className="px-4 pt-1 pb-2 flex items-start justify-between gap-3 border-b border-border/40 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="secondary" className="text-[10px] uppercase font-bold tracking-wider">
                        {selectedRoom ? "Office / Room" : selectedTarget.category}
                      </Badge>
                      {selectedGrid && (
                        <button
                          type="button"
                          onClick={() => copyGeocode(selectedGrid.geocode)}
                          className="inline-flex items-center gap-1 rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary hover:bg-primary/20 active:scale-95 transition"
                          title="Click to copy grid code"
                        >
                          <Grid3x3 className="h-3 w-3" />
                          <span>{selectedGrid.geocode}</span>
                          <Copy className="h-2.5 w-2.5 ml-0.5 opacity-70" />
                        </button>
                      )}
                    </div>
                    <h2 className="mt-1 truncate text-xl font-bold tracking-tight text-foreground">
                      {selectedTarget.name}
                    </h2>
                    {selectedRoom && (
                      <p className="truncate text-xs text-muted-foreground">
                        {[
                          selectedRoom.buildingName,
                          selectedRoom.floor && `Floor ${selectedRoom.floor}`,
                          selectedRoom.department,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:bg-muted"
                    onClick={() => {
                      setSelectedBuilding(null);
                      setSelectedRoom(null);
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                {/* Scrollable middle body */}
                <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 no-scrollbar">
                  {/* Distance & Walking Time info box */}
                  <div className="flex items-center justify-between rounded-2xl bg-secondary/40 border border-border/60 p-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                        <Navigation className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-foreground">
                          {distanceToSelection !== null
                            ? `~${fmtDistance(distanceToSelection)} away`
                            : "Campus location"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {distanceToSelection !== null
                            ? `Approx ${Math.max(1, Math.round(distanceToSelection / 80))} min walk from current location`
                            : "Directions ready to navigate"}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-primary rounded-full"
                        onClick={shareTarget}
                        title="Share place"
                      >
                        <Share2 className="h-4 w-4" />
                      </Button>
                      {selectedRoom && (
                        <Link
                          to="/offices/$officeId"
                          params={{ officeId: selectedRoom.id }}
                          className="text-xs font-semibold text-primary hover:underline px-1"
                        >
                          Details →
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* Offices inside this building */}
                  {officesInBuilding.length > 0 && !selectedRoom && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Offices & Units in this building ({officesInBuilding.length})
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                        {officesInBuilding.map((room) => (
                          <button
                            key={room.id}
                            type="button"
                            onClick={() => selectRoom(room)}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border/60 bg-card px-3 py-1.5 text-xs text-foreground hover:border-primary/50 hover:bg-secondary active:scale-95 transition shadow-sm"
                          >
                            <Building2 className="h-3 w-3 text-primary" />
                            <span className="font-medium">{room.name}</span>
                            {room.floor && (
                              <span className="text-[10px] text-muted-foreground">Floor {room.floor}</span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Geographic Coordinates info */}
                  <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                    <span>Coordinates</span>
                    <span className="font-mono text-[11px]">
                      {selectedTarget.lat.toFixed(6)}, {selectedTarget.lng.toFixed(6)}
                    </span>
                  </div>
                </div>

                {/* Sticky Bottom Actions */}
                <div className="p-4 py-2 border-t border-border/50 bg-card/95 safe-bottom shrink-0 space-y-2">
                  {/* Mode switcher pills */}
                  <div className="grid grid-cols-3 gap-2">
                    {(["foot", "bike", "car"] as RouteProfile[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setProfile(p)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition active:scale-95 ${
                          profile === p
                            ? "border-primary bg-primary/10 text-primary font-bold shadow-sm"
                            : "border-border/60 bg-secondary/30 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span>{p === "foot" ? "🚶 Walk" : p === "bike" ? "🚲 Bike" : "🚗 Drive"}</span>
                      </button>
                    ))}
                  </div>

                  {/* Big Vibrant Primary CTA Button */}
                  <Button
                    className="w-full h-12 rounded-2xl text-base font-bold shadow-xl bg-gradient-to-r from-primary to-accent text-primary-foreground active:scale-[0.98] transition-all"
                    onClick={() => navigateTo(selectedTarget)}
                  >
                    <Navigation className="mr-2 h-5 w-5" /> Start Directions
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- Tapped-Pin Bottom Sheet (Halfway on mobile) ---------------- */}
          {tappedPin && !selectedTarget && !routeInfo && (
            <div className="fixed inset-x-0 bottom-0 z-[2000] flex justify-center pointer-events-none">
              <div className="pointer-events-auto w-full max-w-lg h-[45vh] min-h-[340px] max-h-[75vh] lg:h-auto lg:max-w-md lg:mb-4 lg:rounded-3xl rounded-t-[32px] border-t border-x lg:border border-border/80 bg-card/95 backdrop-blur-2xl shadow-[0_-12px_45px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
                <div className="mx-auto mt-3 mb-1.5 h-1.5 w-12 rounded-full bg-muted-foreground/35 shrink-0" />

                <div className="px-4 pt-1 pb-2 flex items-start justify-between gap-3 border-b border-border/40 shrink-0">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary">
                      <MapPin className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-foreground">
                        {tappedPin.geocode ? `Grid Pin · ${tappedPin.geocode}` : "Dropped Pin"}
                      </div>
                      <div className="truncate text-xs text-muted-foreground font-mono">
                        {tappedPin.lat.toFixed(6)}, {tappedPin.lng.toFixed(6)}
                      </div>
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0 rounded-full text-muted-foreground"
                    onClick={() => setTappedPin(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                  <div className="rounded-2xl bg-secondary/40 border border-border/60 p-3 text-xs text-muted-foreground">
                    {distanceToPin !== null
                      ? `~${fmtDistance(distanceToPin)} from your position · Approx ${Math.max(1, Math.round(distanceToPin / 80))} min walk`
                      : "Custom dropped pin on campus"}
                  </div>
                </div>

                <div className="p-4 pt-2 border-t border-border/50 bg-card/95 safe-bottom shrink-0 grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    className="h-12 rounded-2xl font-medium"
                    onClick={() => setTappedPin(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    className="h-12 rounded-2xl font-bold bg-primary text-primary-foreground shadow-md text-sm"
                    onClick={() => {
                      const p = tappedPin;
                      setTappedPin(null);
                      navigateToCoord(p.lat, p.lng);
                    }}
                  >
                    <Navigation className="mr-1.5 h-4 w-4" /> Directions
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- Mobile Bottom Bar Quick Peek (When nothing is selected) ---------------- */}
          {!selectedTarget && !tappedPin && !routeInfo && (
            <div className="lg:hidden fixed inset-x-0 bottom-0 z-[800] flex justify-center p-3 safe-bottom pointer-events-none">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="pointer-events-auto flex items-center justify-between w-full max-w-md rounded-2xl border border-border/80 bg-card/90 px-4 py-3 shadow-xl backdrop-blur-xl active:scale-[0.98] transition"
              >
                <div className="flex items-center gap-2.5">
                  <div className="grid h-8 w-8 place-items-center rounded-xl bg-primary/15 text-primary">
                    <Compass className="h-4 w-4" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-semibold text-foreground">Explore Campus</div>
                    <div className="text-[10px] text-muted-foreground">
                      {saved.length} saved · {history.length} visited · Grid lookup
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs font-semibold text-primary">
                  <span>View</span>
                  <ChevronUp className="h-4 w-4" />
                </div>
              </button>
            </div>
          )}
        </main>
      </div>

      {/* ---------------- Trip Review Dialog ---------------- */}
      <Dialog open={!!reviewFor} onOpenChange={(o) => !o && setReviewFor(null)}>
        <DialogContent className="sm:max-w-md rounded-3xl z-[10000]">
          <DialogHeader>
            <DialogTitle className="text-center sm:text-left text-lg">
              Trip to {reviewFor?.name} complete!
            </DialogTitle>
            <DialogDescription className="text-center sm:text-left text-xs">
              How accurate was your walking route? Your feedback helps calibrate campus pathways.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-center gap-1 py-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                onClick={() => setReviewRating(n)}
                className="p-1.5 transition active:scale-90"
              >
                <Star
                  className={`h-8 w-8 transition ${
                    n <= reviewRating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"
                  }`}
                />
              </button>
            ))}
          </div>
          <Textarea
            placeholder="Add comments on obstacles, construction, or shortcut tips... (optional)"
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            rows={3}
            className="rounded-xl bg-secondary/40 border-border/60"
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" className="rounded-xl" onClick={() => setReviewFor(null)}>
              Skip
            </Button>
            <Button className="rounded-xl font-bold" onClick={submitReview}>
              Submit review
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- helpers ---------------- */

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="rounded-xl bg-background/50 border border-border/40 p-2 text-center">
      <div className="mx-auto flex justify-center text-primary">{icon}</div>
      <div className="mt-1 truncate text-sm font-semibold tabular-nums">{value}</div>
      <div className="text-[10px] text-muted-foreground capitalize">{label}</div>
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
