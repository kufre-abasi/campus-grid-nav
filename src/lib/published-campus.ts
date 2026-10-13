/**
 * Public (published) campus data.
 *
 * Admins publish a campus from the admin console; once published, its grid,
 * buildings and map-editor features become readable by everyone (including
 * signed-out visitors) through the public read policies. This module loads
 * that data for the public map and falls back to the bundled demo campus when
 * nothing has been published yet.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  BUILDINGS as DEMO_BUILDINGS,
  GRIDS as DEMO_GRIDS,
  CAMPUS_CENTER,
  type Building,
  type Grid,
} from "@/lib/campus-data";
import { cellDegrees } from "@/lib/grid-builder";
import type { DrawnFeature } from "@/components/CampusMap";
import { validFeatureColor } from "@/lib/feature-colors";
import { controlPointOrder } from "@/lib/control-point-display";

export interface PublishedCampus {
  id: string;
  name: string;
  address: string | null;
  centerLat: number;
  centerLng: number;
  gridRows: number;
  gridCols: number;
  gridSizeM: number;
}

/** An office / lecture hall captured inside a building. */
export interface PublishedRoom {
  id: string;
  name: string;
  floor: string | null;
  department: string | null;
  faculty: string | null;
  buildingId: string | null;
  buildingName: string | null;
  lat: number | null;
  lng: number | null;
  geocode: string | null;
}

export interface PublishedData {
  campus: PublishedCampus | null;
  campuses: PublishedCampus[];
  center: [number, number];
  grids: Grid[];
  buildings: Building[];
  rooms: PublishedRoom[];
  features: DrawnFeature[];
  loading: boolean;
  /** Which campus to show; null keeps the first published one. */
  select: (id: string) => void;
}

function coordsOf(
  geojson: unknown,
): { type: DrawnFeature["type"]; coords: [number, number][] } | null {
  const g = geojson as { type?: string; geometry?: { type?: string; coordinates?: unknown } };
  const geom = g?.geometry ?? (g as { type?: string; coordinates?: unknown });
  const t = (geom as { type?: string })?.type;
  const c = (geom as { coordinates?: unknown })?.coordinates;
  if (!t || !c) return null;
  const pt = (p: unknown) => {
    const a = p as [number, number];
    return [a[1], a[0]] as [number, number];
  };
  if (t === "Point") return { type: "point", coords: [pt(c)] };
  if (t === "LineString") return { type: "line", coords: (c as unknown[]).map(pt) };
  if (t === "Polygon")
    return { type: "polygon", coords: ((c as unknown[])[0] as unknown[]).map(pt) };
  return null;
}

export function usePublishedCampus(): PublishedData {
  const [campuses, setCampuses] = useState<PublishedCampus[]>([]);
  const [campus, setCampus] = useState<PublishedCampus | null>(null);
  const [grids, setGrids] = useState<Grid[] | null>(null);
  const [buildings, setBuildings] = useState<Building[] | null>(null);
  const [rooms, setRooms] = useState<PublishedRoom[]>([]);
  const [features, setFeatures] = useState<DrawnFeature[]>([]);
  const [loading, setLoading] = useState(true);
  /** Bumped whenever admin data changes, so the public map stays in sync. */
  const [tick, setTick] = useState(0);

  // Live sync: any publish/edit in the admin console refreshes the public map.
  useEffect(() => {
    const channel = supabase
      .channel("published-campus-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "campuses" }, () =>
        setTick((t) => t + 1),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "grids" }, () =>
        setTick((t) => t + 1),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "buildings" }, () =>
        setTick((t) => t + 1),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms" }, () =>
        setTick((t) => t + 1),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "features" }, () =>
        setTick((t) => t + 1),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("campuses")
        .select('id, name, address, "centerLat", "centerLng", "gridRows", "gridCols", "gridSizeM"')
        .eq("published", true)
        .order("name");
      if (cancelled) return;
      const list = (data ?? []) as PublishedCampus[];
      setCampuses(list);
      setCampus((prev) => list.find((c) => c.id === prev?.id) ?? list[0] ?? null);
      if (list.length === 0) {
        setGrids(null);
        setBuildings(null);
        setRooms([]);
        setFeatures([]);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tick]);

  useEffect(() => {
    if (!campus) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const [g, b, f, r] = await Promise.all([
        (async () => {
          // Read every cell: the API caps responses at 1000 rows.
          const all: any[] = [];
          for (let from = 0; ; from += 1000) {
            const { data, error } = await supabase
              .from("grids")
              .select('id, "campusId", geocode, row, col, "centerLat", "centerLng"')
              .eq("campusId", campus.id)
              .order("row")
              .order("col")
              .range(from, from + 999);
            if (error) return { data: all, error };
            all.push(...(data ?? []));
            if (!data || data.length < 1000) break;
          }
          return { data: all, error: null };
        })(),
        supabase.from("buildings").select("*").eq("campusId", campus.id).order("name"),
        supabase.from("features").select("*").eq("campusId", campus.id),
        supabase
          .from("rooms")
          .select('id, name, floor, department, faculty, "buildingId", lat, lng, geocode')
          .eq("campusId", campus.id)
          .order("name"),
      ]);
      if (cancelled) return;

      const { dLat, dLng } = cellDegrees({ centerLat: campus.centerLat, sizeM: campus.gridSizeM });
      const cells: Grid[] = (g.data ?? []).map((row) => {
        const south = row.centerLat - dLat / 2;
        const west = row.centerLng - dLng / 2;
        return {
          id: row.id,
          geocode: row.geocode,
          row: row.row,
          col: row.col,
          centerLat: row.centerLat,
          centerLng: row.centerLng,
          bounds: [
            [south, west],
            [south + dLat, west + dLng],
          ],
        };
      });

      const findCell = (lat: number, lng: number) =>
        cells.find(
          (c) =>
            lat >= c.bounds[0][0] &&
            lat <= c.bounds[1][0] &&
            lng >= c.bounds[0][1] &&
            lng <= c.bounds[1][1],
        ) ?? null;

      setGrids(cells);
      setBuildings(
        (b.data ?? []).map((row) => ({
          id: row.id,
          name: row.name,
          category: row.category,
          lat: row.lat,
          lng: row.lng,
          gridId: findCell(row.lat, row.lng)?.id ?? "",
        })),
      );
      const buildingNames = new Map((b.data ?? []).map((x) => [x.id, x.name]));
      setRooms(
        ((r.data ?? []) as Omit<PublishedRoom, "buildingName">[]).map((row) => ({
          ...row,
          buildingName: row.buildingId ? (buildingNames.get(row.buildingId) ?? null) : null,
        })),
      );
      setFeatures(
        (f.data ?? [])
          .map((row) => {
            const parsed = coordsOf(row.geojson);
            if (!parsed) return null;
            return {
              id: row.id,
              type: parsed.type,
              name: row.name,
              category: row.category,
              color: validFeatureColor(row.color) ? row.color : null,
              controlOrder: controlPointOrder(row.geojson),
              coords: parsed.coords,
            } as DrawnFeature;
          })
          .filter(Boolean) as DrawnFeature[],
      );
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [campus, tick]);

  const published = campus && grids && buildings ? { campus, grids, buildings } : null;

  return {
    campus,
    campuses,
    center: published ? [published.campus.centerLat, published.campus.centerLng] : CAMPUS_CENTER,
    grids: published?.grids ?? DEMO_GRIDS,
    buildings: published?.buildings ?? DEMO_BUILDINGS,
    rooms: published ? rooms : [],
    features: published ? features : [],
    loading,
    select: (id: string) => setCampus(campuses.find((c) => c.id === id) ?? campus),
  };
}
