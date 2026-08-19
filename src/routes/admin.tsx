import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api, auth } from "@/lib/api";

type OrgRole = "VIEWER" | "EDITOR" | "ADMIN" | "OWNER";
interface Me {
  id: string;
  email: string;
  displayName?: string | null;
  role: string;
  orgId?: string | null;
  orgRole?: OrgRole | null;
}
interface OrgMembership {
  orgId: string;
  role: OrgRole;
  org: { id: string; name: string; slug: string };
}

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth/login" });
  },
  head: () => ({
    meta: [
      { title: "Admin · GeoGrid Campus" },
      {
        name: "description",
        content: "Manage members, campuses, grids, buildings and bulk imports.",
      },
    ],
  }),
  component: AdminLayout,
});

const RANK: Record<OrgRole, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 };

function AdminLayout() {
  const nav = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [orgs, setOrgs] = useState<OrgMembership[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [meRes, orgsRes] = await Promise.all([
          api<Me>("/auth/me"),
          api<OrgMembership[]>("/orgs"),
        ]);
        setMe(meRes);
        setOrgs(orgsRes);
        if (!auth.orgId && orgsRes[0]) auth.setOrg(orgsRes[0].orgId);
      } catch (e: any) {
        setErr(e.message);
        if (
          String(e.message).includes("401") ||
          String(e.message).toLowerCase().includes("unauthorized")
        ) {
          void auth.signOut();
          nav({ to: "/auth/login" });
        }
      }
    })();
  }, [nav]);

  const orgRole: OrgRole | null =
    orgs.find((o) => o.orgId === auth.orgId)?.role ?? me?.orgRole ?? null;

  function switchOrg(id: string) {
    auth.setOrg(id);
    window.location.reload();
  }

  async function signOut() {
    await auth.signOut();
    nav({ to: "/auth/login" });
  }

  const allTabs: { to: string; label: string; min: OrgRole }[] = [
    { to: "/admin", label: "Dashboard", min: "VIEWER" },
    { to: "/admin/editor", label: "Editor", min: "EDITOR" },
    { to: "/admin/members", label: "Members", min: "ADMIN" },
    { to: "/admin/imports", label: "Imports", min: "EDITOR" },
    { to: "/admin/campuses", label: "Campuses", min: "ADMIN" },
    { to: "/admin/grids", label: "Grids", min: "EDITOR" },
    { to: "/admin/buildings", label: "Buildings", min: "VIEWER" },
    { to: "/admin/features", label: "Features", min: "VIEWER" },
    { to: "/admin/audit", label: "Audit", min: "ADMIN" },
  ];
  const tabs = orgRole ? allTabs.filter((t) => RANK[orgRole] >= RANK[t.min]) : allTabs.slice(0, 1);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
            ← Map
          </Link>
          <h1 className="text-lg font-semibold">Admin</h1>
          <div className="ml-auto flex items-center gap-3 text-sm">
            {orgs.length > 0 && (
              <select
                value={auth.orgId ?? ""}
                onChange={(e) => switchOrg(e.target.value)}
                className="rounded-md border border-border bg-background px-2 py-1"
              >
                {orgs.map((o) => (
                  <option key={o.orgId} value={o.orgId}>
                    {o.org.name} · {o.role}
                  </option>
                ))}
              </select>
            )}
            {me && (
              <div className="hidden sm:flex items-center gap-2 text-muted-foreground">
                <span>{me.displayName ?? me.email}</span>
              </div>
            )}
            <button
              onClick={signOut}
              className="rounded-md border border-border px-3 py-1 hover:bg-muted"
            >
              Sign out
            </button>
          </div>
        </div>
        <nav className="mx-auto max-w-6xl overflow-x-auto px-4">
          <ul className="flex gap-1 pb-1">
            {tabs.map((t) => (
              <li key={t.to}>
                <Link
                  to={t.to as any}
                  activeOptions={{ exact: t.to === "/admin" }}
                  className="inline-flex rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground [&.active]:bg-primary [&.active]:text-primary-foreground"
                  activeProps={{ className: "active" }}
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        {err && <p className="mb-3 text-sm text-destructive">{err}</p>}
        <Outlet />
      </main>
    </div>
  );
}
