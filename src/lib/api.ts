import { supabase } from "@/integrations/supabase/client";
import { geocodeBuildingPatch, geocodeFeaturePatch } from "@/lib/auto-geocode";
import { prioritizePublishedCampuses } from "@/lib/campus-selection";

const ORG_KEY = "orgId";

/** Legacy export kept for compatibility; the app now talks to Lovable Cloud directly. */
export const API_URL = "";

export const auth = {
  get orgId() {
    try {
      return localStorage.getItem(ORG_KEY);
    } catch {
      return null;
    }
  },
  setOrg(orgId: string) {
    try {
      localStorage.setItem(ORG_KEY, orgId);
    } catch {
      /* ignore */
    }
  },
  clear() {
    try {
      localStorage.removeItem(ORG_KEY);
    } catch {
      /* ignore */
    }
  },
  async signOut() {
    this.clear();
    await supabase.auth.signOut();
  },
};

type Role = "VIEWER" | "EDITOR" | "ADMIN" | "OWNER";

async function currentUserId() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Unauthorized");
  return data.user.id;
}

async function resolveOrgId() {
  const stored = auth.orgId;
  if (stored) return stored;
  const userId = await currentUserId();
  const { data } = await supabase.from("memberships").select("orgId").eq("userId", userId).limit(1);
  const id = data?.[0]?.orgId;
  if (!id) throw new Error("No workspace found for this account");
  if (id) auth.setOrg(id);
  return id;
}

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  return res.data as NonNullable<T>;
}

async function logAudit(
  orgId: string,
  action: string,
  entity: string,
  entityId?: string | null,
  diff?: unknown,
) {
  try {
    const userId = await currentUserId();
    await supabase.from("audit_logs").insert({
      orgId,
      userId,
      action,
      entity,
      entityId: entityId ?? null,
      diff: (diff ?? null) as never,
    });
  } catch {
    /* audit failures must never break the action */
  }
}

/**
 * Thin data layer over Lovable Cloud that preserves the REST-ish call sites
 * used across the admin UI (and mirrors the NestJS API in /backend).
 */
export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const [rawPath, rawQuery] = path.split("?");
  const q = new URLSearchParams(rawQuery ?? "");
  const seg = rawPath.split("/").filter(Boolean);
  const body = init.body ? JSON.parse(init.body as string) : undefined;

  // ---------- auth ----------
  if (rawPath === "/auth/me") {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new Error("Unauthorized");
    const orgId = await resolveOrgId().catch(() => null);
    const [{ data: profile }, { data: membership }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle(),
      orgId
        ? supabase
            .from("memberships")
            .select("role")
            .eq("userId", data.user.id)
            .eq("orgId", orgId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    return {
      id: data.user.id,
      email: data.user.email,
      displayName: profile?.displayName ?? data.user.email,
      role: "USER",
      orgId,
      orgRole: (membership as { role?: Role } | null)?.role ?? null,
    } as T;
  }

  // ---------- organizations ----------
  if (rawPath === "/orgs" && method === "GET") {
    const userId = await currentUserId();
    const rows = unwrap(
      await supabase
        .from("memberships")
        .select("orgId, role, organizations(id, name, slug)")
        .eq("userId", userId),
    );
    return (rows ?? []).map((r: Record<string, unknown>) => ({
      orgId: r.orgId,
      role: r.role,
      org: r.organizations,
    })) as T;
  }

  if (rawPath === "/orgs/current/stats") {
    const orgId = await resolveOrgId();
    const count = async (table: string) =>
      (
        await supabase
          .from(table as never)
          .select("id", { count: table === "grids" ? "estimated" : "exact", head: true })
          .eq("orgId", orgId)
      ).count ?? 0;
    const [campuses, grids, buildings, features, members, imports] = await Promise.all([
      count("campuses"),
      count("grids"),
      count("buildings"),
      count("features"),
      count("memberships"),
      count("import_jobs"),
    ]);
    return { campuses, grids, buildings, features, members, imports } as T;
  }

  if (rawPath === "/orgs/current/members" && method === "GET") {
    const orgId = await resolveOrgId();
    // memberships.userId points at auth.users, so there is no embeddable
    // relationship to profiles — the two reads are joined in JS instead.
    const rows =
      unwrap(
        await supabase
          .from("memberships")
          .select('userId, role, createdAt')
          .eq("orgId", orgId)
          .order("createdAt"),
      ) ?? [];
    const ids = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean))) as string[];
    const { data: people } = ids.length
      ? await supabase.from("profiles").select('id, email, displayName, avatarUrl').in("id", ids)
      : { data: [] };
    const byId = new Map((people ?? []).map((p) => [p.id, p]));
    return rows.map((r: Record<string, unknown>) => ({
      userId: r.userId,
      role: r.role,
      createdAt: r.createdAt,
      user: byId.get(r.userId as string) ?? { id: r.userId, email: "unknown" },
    })) as T;
  }

  if (rawPath === "/orgs/current/invites" && method === "POST") {
    const orgId = await resolveOrgId();
    const { inviteMember } = await import("./workspace.functions");
    return (await inviteMember({
      data: { orgId, email: body.email, role: body.role },
    })) as T;
  }

  if (seg[0] === "orgs" && seg[1] === "current" && seg[2] === "members" && seg[3]) {
    const orgId = await resolveOrgId();
    const userId = seg[3];
    if (method === "PATCH") {
      unwrap(
        await supabase
          .from("memberships")
          .update({ role: body.role })
          .eq("orgId", orgId)
          .eq("userId", userId)
          .select("id"),
      );
      await logAudit(orgId, "member.role", "membership", userId, { role: body.role });
      return { ok: true } as T;
    }
    if (method === "DELETE") {
      unwrap(
        await supabase
          .from("memberships")
          .delete()
          .eq("orgId", orgId)
          .eq("userId", userId)
          .select("id"),
      );
      await logAudit(orgId, "member.remove", "membership", userId);
      return { ok: true } as T;
    }
  }

  if (rawPath === "/orgs/current/audit") {
    const orgId = await resolveOrgId();
    let query = supabase
      .from("audit_logs")
      .select("*")
      .eq("orgId", orgId)
      .order("ts", { ascending: false })
      .limit(Math.min(Number(q.get("take")) || 100, 500));
    if (q.get("entity")) query = query.eq("entity", q.get("entity")!);
    if (q.get("entityId")) query = query.eq("entityId", q.get("entityId")!);
    const rows = unwrap(await query) ?? [];
    const ids = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean))) as string[];
    const { data: people } = ids.length
      ? await supabase.from("profiles").select("id, email, displayName").in("id", ids)
      : { data: [] };
    const map = new Map((people ?? []).map((p) => [p.id, p]));
    return rows.map((r) => ({ ...r, actor: r.userId ? (map.get(r.userId) ?? null) : null })) as T;
  }

  // ---------- campuses ----------
  if (rawPath === "/campus" && method === "GET") {
    const orgId = await resolveOrgId();
    return prioritizePublishedCampuses(
      unwrap(await supabase.from("campuses").select("*").eq("orgId", orgId).order("name")) ?? [],
    ) as T;
  }
  if (rawPath === "/campus" && method === "POST") {
    const orgId = await resolveOrgId();
    const row = unwrap(
      await supabase
        .from("campuses")
        .insert({ ...body, orgId } as never)
        .select("*")
        .single(),
    ) as { id: string };
    await logAudit(orgId, "campus.create", "campus", row.id, body);
    return row as T;
  }
  if (seg[0] === "campus" && seg[1]) {
    const orgId = await resolveOrgId();
    const campusId = seg[1];

    // Version history for a campus (create / update / publish entries).
    if (seg[2] === "history") {
      const rows =
        unwrap(
          await supabase
            .from("audit_logs")
            .select("*")
            .eq("orgId", orgId)
            .eq("entity", "campus")
            .eq("entityId", campusId)
            .order("ts", { ascending: false }),
        ) ?? [];
      const ids = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean))) as string[];
      const { data: people } = ids.length
        ? await supabase.from("profiles").select("id, email, displayName").in("id", ids)
        : { data: [] };
      const map = new Map((people ?? []).map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, actor: r.userId ? (map.get(r.userId) ?? null) : null })) as T;
    }

    if (method === "PATCH") {
      const { data: before } = await supabase
        .from("campuses")
        .select("*")
        .eq("id", campusId)
        .single();
      const row = unwrap(
        await supabase
          .from("campuses")
          .update({
            ...body,
            version: ((before as { version?: number } | null)?.version ?? 1) + 1,
            updatedAt: new Date().toISOString(),
          } as never)
          .eq("id", campusId)
          .select("*")
          .single(),
      ) as { id: string; version: number; published: boolean };
      const action =
        "published" in body
          ? body.published
            ? "campus.publish"
            : "campus.unpublish"
          : "campus.update";
      await logAudit(orgId, action, "campus", campusId, {
        before,
        after: row,
        version: row.version,
      });
      return row as T;
    }
  }

  // ---------- grids ----------
  if (seg[0] === "grids") {
    const orgId = await resolveOrgId();
    if (seg.length === 1 && method === "GET") {
      const campusId = q.get("campusId");
      const fields = q.get("fields") || "*";
      if (campusId) {
        // Large (5 m) grids: read whole rows of cells in parallel bands that
        // each fit the 1000-row response cap, using the (campusId,row,col) index.
        const { data: c } = await supabase
          .from("campuses")
          .select('"gridRows", "gridCols"')
          .eq("id", campusId)
          .maybeSingle();
        const cols = Math.max(1, c?.gridCols ?? 1000);
        const maxRow = Math.max(0, (c?.gridRows ?? 1) - 1);
        const band = Math.max(1, Math.floor(1000 / cols));
        const bands: [number, number][] = [];
        for (let r = 0; r <= maxRow; r += band) bands.push([r, Math.min(maxRow, r + band - 1)]);
        const out: unknown[][] = new Array(bands.length);
        const fetchBand = async (i: number) => {
          const [a, b] = bands[i];
          const all: unknown[] = [];
          for (let from = 0; ; from += 1000) {
            const page =
              unwrap(
                await supabase
                  .from("grids")
                  .select(fields)
                  .eq("campusId", campusId)
                  .gte("row", a)
                  .lte("row", b)
                  .order("row")
                  .order("col")
                  .range(from, from + 999),
              ) ?? [];
            all.push(...(page as unknown[]));
            if ((page as unknown[]).length < 1000) break;
          }
          out[i] = all;
        };
        let next = 0;
        const worker = async () => {
          while (next < bands.length) await fetchBand(next++);
        };
        await Promise.all(Array.from({ length: Math.min(8, bands.length) }, worker));
        // Cells that sit outside the current rows (stale) are picked up too.
        const tail =
          unwrap(
            await supabase.from("grids").select(fields).eq("campusId", campusId).gt("row", maxRow).limit(1000),
          ) ?? [];
        return [...out.flat(), ...(tail as unknown[])] as T;
      }
      const rows: unknown[] = [];
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        const page =
          unwrap(
            await supabase
              .from("grids")
              .select(fields)
              .eq("orgId", orgId)
              .order("campusId")
              .order("row")
              .order("col")
              .range(from, from + pageSize - 1),
          ) ?? [];
        rows.push(...(page as unknown[]));
        if ((page as unknown[]).length < pageSize) break;
      }
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const row = unwrap(
        await supabase
          .from("grids")
          .insert({ ...body, orgId } as never)
          .select("*")
          .single(),
      ) as { id: string };
      await logAudit(orgId, "grid.create", "grid", row.id, body);
      return row as T;
    }
    if (seg[2] === "history") {
      const rows =
        unwrap(
          await supabase
            .from("audit_logs")
            .select("*")
            .eq("orgId", orgId)
            .eq("entity", "grid")
            .eq("entityId", seg[1])
            .order("ts", { ascending: false }),
        ) ?? [];
      const ids = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean))) as string[];
      const { data: people } = ids.length
        ? await supabase.from("profiles").select("id, email, displayName").in("id", ids)
        : { data: [] };
      const map = new Map((people ?? []).map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, actor: r.userId ? (map.get(r.userId) ?? null) : null })) as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const { data: before } = await supabase.from("grids").select("*").eq("id", seg[1]).single();
      const row = unwrap(
        await supabase
          .from("grids")
          .update({
            ...body,
            version: (before?.version ?? 1) + 1,
            updatedAt: new Date().toISOString(),
          })
          .eq("id", seg[1])
          .select("*")
          .single(),
      );
      await logAudit(orgId, "grid.update", "grid", seg[1], { before, after: row });
      return row as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      unwrap(await supabase.from("grids").delete().eq("id", seg[1]).select("id"));
      await logAudit(orgId, "grid.delete", "grid", seg[1]);
      return { ok: true } as T;
    }
  }

  // ---------- buildings ----------
  if (seg[0] === "buildings") {
    const orgId = await resolveOrgId();
    if (seg.length === 1 && method === "GET") {
      let query = supabase.from("buildings").select("*").eq("orgId", orgId).order("name");
      if (q.get("campusId")) query = query.eq("campusId", q.get("campusId")!);
      if (q.get("q")) query = query.ilike("name", `%${q.get("q")}%`);
      return (unwrap(await query) ?? []) as T;
    }
    if (seg.length === 1 && method === "POST") {
      const b = body as Record<string, unknown>;
      const auto = await geocodeBuildingPatch(b.campusId as string, b.lat, b.lng);
      const row = unwrap(
        await supabase
          .from("buildings")
          .insert({ ...body, ...(auto ?? {}), orgId } as never)
          .select("*")
          .single(),
      ) as { id: string };
      await logAudit(orgId, "building.create", "building", row.id, { ...body, ...(auto ?? {}) });
      return row as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const b = body as Record<string, unknown>;
      let auto: Awaited<ReturnType<typeof geocodeBuildingPatch>> = null;
      if (b.lat !== undefined || b.lng !== undefined || b.campusId !== undefined) {
        const { data: cur } = await supabase
          .from("buildings")
          .select('"campusId", lat, lng')
          .eq("id", seg[1])
          .maybeSingle();
        auto = await geocodeBuildingPatch(
          (b.campusId as string) ?? cur?.campusId,
          (b.lat as number) ?? cur?.lat,
          (b.lng as number) ?? cur?.lng,
        );
      }
      const row = unwrap(
        await supabase
          .from("buildings")
          .update({ ...body, ...(auto ?? {}), updatedAt: new Date().toISOString() })
          .eq("id", seg[1])
          .select("*")
          .single(),
      );
      await logAudit(orgId, "building.update", "building", seg[1], { ...body, ...(auto ?? {}) });
      return row as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      unwrap(await supabase.from("buildings").delete().eq("id", seg[1]).select("id"));
      await logAudit(orgId, "building.delete", "building", seg[1]);
      return { ok: true } as T;
    }
  }

  // ---------- rooms / offices ----------
  if (seg[0] === "rooms") {
    const orgId = await resolveOrgId();
    if (seg.length === 1 && method === "GET") {
      let query = supabase.from("rooms").select("*").eq("orgId", orgId).order("name");
      if (q.get("campusId")) query = query.eq("campusId", q.get("campusId")!);
      if (q.get("buildingId")) query = query.eq("buildingId", q.get("buildingId")!);
      if (q.get("q")) query = query.ilike("name", `%${q.get("q")}%`);
      return (unwrap(await query) ?? []) as T;
    }
    if (seg.length === 1 && method === "POST") {
      const b = body as Record<string, unknown>;
      // Offices inherit the coordinate (and therefore the cell) of their building.
      let lat = b.lat as number | undefined;
      let lng = b.lng as number | undefined;
      if ((lat == null || lng == null) && b.buildingId) {
        const { data: host } = await supabase
          .from("buildings")
          .select("lat, lng")
          .eq("id", b.buildingId as string)
          .maybeSingle();
        lat = lat ?? host?.lat;
        lng = lng ?? host?.lng;
      }
      const auto = await geocodeBuildingPatch(b.campusId as string, lat, lng);
      const row = unwrap(
        await supabase
          .from("rooms")
          .insert({
            ...body,
            lat: lat ?? null,
            lng: lng ?? null,
            geocode: auto?.geocode ?? null,
            orgId,
          } as never)
          .select("*")
          .single(),
      ) as { id: string };
      await logAudit(orgId, "room.create", "room", row.id, body);
      return row as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const row = unwrap(
        await supabase
          .from("rooms")
          .update({ ...body, updatedAt: new Date().toISOString() } as never)
          .eq("id", seg[1])
          .select("*")
          .single(),
      );
      await logAudit(orgId, "room.update", "room", seg[1], body);
      return row as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      unwrap(await supabase.from("rooms").delete().eq("id", seg[1]).select("id"));
      await logAudit(orgId, "room.delete", "room", seg[1]);
      return { ok: true } as T;
    }
  }

  // ---------- features ----------
  if (seg[0] === "features") {
    const orgId = await resolveOrgId();
    if (seg.length === 1 && method === "GET") {
      let query = supabase.from("features").select("*").eq("orgId", orgId).order("updatedAt", {
        ascending: false,
      });
      if (q.get("campusId")) query = query.eq("campusId", q.get("campusId")!);
      return (unwrap(await query) ?? []) as T;
    }
    if (seg.length === 1 && method === "POST") {
      const userId = await currentUserId();
      const b = body as Record<string, unknown>;
      const auto = await geocodeFeaturePatch(b.campusId as string, b.geojson);
      const row = unwrap(
        await supabase
          .from("features")
          .insert({ ...body, ...(auto ?? {}), orgId, createdBy: userId } as never)
          .select("*")
          .single(),
      ) as { id: string };
      await logAudit(orgId, "feature.create", "feature", row.id, { ...body, ...(auto ?? {}) });
      return row as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const b = body as Record<string, unknown>;
      let auto: Awaited<ReturnType<typeof geocodeFeaturePatch>> = null;
      if (b.geojson !== undefined || b.campusId !== undefined) {
        const { data: cur } = await supabase
          .from("features")
          .select('"campusId", geojson')
          .eq("id", seg[1])
          .maybeSingle();
        auto = await geocodeFeaturePatch(
          (b.campusId as string) ?? cur?.campusId,
          b.geojson ?? cur?.geojson,
        );
      }
      const row = unwrap(
        await supabase
          .from("features")
          .update({ ...body, ...(auto ?? {}), updatedAt: new Date().toISOString() })
          .eq("id", seg[1])
          .select("*")
          .single(),
      );
      await logAudit(orgId, "feature.update", "feature", seg[1], { ...body, ...(auto ?? {}) });
      return row as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      unwrap(await supabase.from("features").delete().eq("id", seg[1]).select("id"));
      await logAudit(orgId, "feature.delete", "feature", seg[1]);
      return { ok: true } as T;
    }
  }

  // ---------- imports ----------
  if (rawPath === "/imports" && method === "GET") {
    const orgId = await resolveOrgId();
    return (unwrap(
      await supabase
        .from("import_jobs")
        .select("*")
        .eq("orgId", orgId)
        .order("createdAt", { ascending: false })
        .limit(50),
    ) ?? []) as T;
  }

  throw new Error(`Unsupported request: ${method} ${path}`);
}
