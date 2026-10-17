import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api, auth } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  ChevronsUpDown,
  Database,
  ExternalLink,
  GraduationCap,
  Grid3x3,
  LayoutDashboard,
  LogOut,
  Map,
  MapPin,
  Moon,
  ShieldAlert,
  Sun,
  Users,
} from "lucide-react";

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
  staticData: { sitemap: "exclude-subtree" },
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

interface TabItem {
  to: string;
  label: string;
  min: OrgRole;
  icon: React.ComponentType<{ className?: string }>;
}

const allTabs: TabItem[] = [
  { to: "/admin", label: "Dashboard", min: "VIEWER", icon: LayoutDashboard },
  { to: "/admin/editor", label: "Editor", min: "EDITOR", icon: MapPin },
  { to: "/admin/data", label: "Data & Assets", min: "VIEWER", icon: Database },
  { to: "/admin/campuses", label: "Campuses", min: "ADMIN", icon: GraduationCap },
  { to: "/admin/grids", label: "Grids", min: "EDITOR", icon: Grid3x3 },
  { to: "/admin/members", label: "Members", min: "ADMIN", icon: Users },
  { to: "/admin/audit", label: "Audit Log", min: "ADMIN", icon: ShieldAlert },
];

function getRoleBadgeClass(role?: OrgRole | null): string {
  switch (role) {
    case "OWNER":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "ADMIN":
      return "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300";
    case "EDITOR":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "VIEWER":
    default:
      return "border-border/60 bg-muted/60 text-muted-foreground";
  }
}

function getInitials(nameOrEmail?: string | null): string {
  if (!nameOrEmail) return "U";
  const parts = nameOrEmail.trim().split(/[\s@._-]+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return nameOrEmail.slice(0, 2).toUpperCase();
}

function AdminLayout() {
  const nav = useNavigate();
  const { theme, toggle: toggleTheme } = useTheme();
  const [me, setMe] = useState<Me | null>(null);
  const [orgs, setOrgs] = useState<OrgMembership[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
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
      } finally {
        setLoading(false);
      }
    })();
  }, [nav]);

  const currentOrg = orgs.find((o) => o.orgId === auth.orgId) ?? orgs[0] ?? null;
  const orgRole: OrgRole | null = currentOrg?.role ?? me?.orgRole ?? null;

  function switchOrg(id: string) {
    auth.setOrg(id);
    window.location.reload();
  }

  async function signOut() {
    await auth.signOut();
    nav({ to: "/auth/login" });
  }

  const tabs = orgRole ? allTabs.filter((t) => RANK[orgRole] >= RANK[t.min]) : allTabs.slice(0, 1);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col selection:bg-primary/20">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 border-b border-border/50 bg-background/80 backdrop-blur-md transition-colors">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 py-2.5">
          {/* Left Brand & Back to Map */}
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border/50 bg-card/50 px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-all hover:bg-muted hover:text-foreground hover:border-border shadow-2xs"
              title="Return to Campus Map"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <Map className="h-3.5 w-3.5 text-primary" />
              <span className="hidden sm:inline font-medium">Map</span>
            </Link>

            <div className="h-4 w-px bg-border/60" />

            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20 shadow-2xs">
                <Grid3x3 className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm tracking-tight text-foreground">GeoGrid</span>
                <span className="rounded-md bg-secondary/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border border-border/40">
                  Admin
                </span>
              </div>
            </div>
          </div>

          {/* Right Org Selector, Theme Toggle & User Menu */}
          <div className="flex items-center gap-2 sm:gap-2.5 text-sm">
            {/* Organization Dropdown */}
            {orgs.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/60 px-2.5 py-1.5 text-xs font-medium text-foreground transition-all hover:bg-muted/80 hover:border-border focus:outline-none focus:ring-1 focus:ring-ring shadow-2xs"
                  >
                    <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="max-w-[110px] sm:max-w-[160px] truncate font-medium">
                      {currentOrg?.org.name ?? "Select Org"}
                    </span>
                    {orgRole && (
                      <span
                        className={cn(
                          "hidden md:inline-flex rounded-full px-1.5 py-0.2 text-[9px] font-semibold uppercase tracking-wider border",
                          getRoleBadgeClass(orgRole),
                        )}
                      >
                        {orgRole}
                      </span>
                    )}
                    <ChevronsUpDown className="h-3 w-3 text-muted-foreground shrink-0 opacity-70" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60 p-1">
                  <div className="px-2 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Organizations
                  </div>
                  {orgs.map((o) => {
                    const isSelected = o.orgId === auth.orgId;
                    return (
                      <DropdownMenuItem
                        key={o.orgId}
                        onClick={() => switchOrg(o.orgId)}
                        className="flex items-center justify-between gap-2 cursor-pointer text-xs py-2 rounded-md"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate font-medium">{o.org.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.2 text-[9px] font-semibold uppercase border",
                              getRoleBadgeClass(o.role),
                            )}
                          >
                            {o.role}
                          </span>
                          {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                        </div>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Theme Toggle Button */}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-card/60 text-muted-foreground transition-all hover:bg-muted hover:text-foreground hover:border-border shadow-2xs"
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            {/* User Profile Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/60 p-1 pr-2 sm:pr-2.5 text-xs text-foreground transition-all hover:bg-muted/80 hover:border-border focus:outline-none focus:ring-1 focus:ring-ring shadow-2xs"
                >
                  <Avatar className="h-6 w-6 text-[10px]">
                    <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                      {getInitials(me?.displayName ?? me?.email ?? "U")}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden sm:inline max-w-[100px] md:max-w-[130px] truncate font-medium">
                    {me?.displayName ?? me?.email?.split("@")[0] ?? "Account"}
                  </span>
                  <ChevronsUpDown className="h-3 w-3 text-muted-foreground opacity-60 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 p-1">
                <div className="px-2.5 py-2 border-b border-border/50">
                  <p className="text-xs font-semibold text-foreground truncate">
                    {me?.displayName ?? "User Account"}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">{me?.email}</p>
                  {orgRole && (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider border",
                          getRoleBadgeClass(orgRole),
                        )}
                      >
                        {orgRole} Role
                      </span>
                    </div>
                  )}
                </div>

                <div className="py-1">
                  <DropdownMenuItem asChild>
                    <Link to="/" className="flex items-center gap-2 cursor-pointer text-xs py-1.5">
                      <Map className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>Campus Map View</span>
                      <ExternalLink className="h-3 w-3 ml-auto opacity-50" />
                    </Link>
                  </DropdownMenuItem>
                  {orgRole && RANK[orgRole] >= RANK.ADMIN && (
                    <DropdownMenuItem asChild>
                      <Link
                        to="/admin/audit"
                        className="flex items-center gap-2 cursor-pointer text-xs py-1.5"
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>Security & Audit Log</span>
                      </Link>
                    </DropdownMenuItem>
                  )}
                </div>

                <div className="border-t border-border/50 pt-1">
                  <DropdownMenuItem
                    onClick={signOut}
                    className="flex items-center gap-2 cursor-pointer text-xs py-1.5 text-destructive focus:text-destructive focus:bg-destructive/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Tab Navigation Row */}
        <div className="border-t border-border/40 bg-card/30 backdrop-blur-xs">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <nav className="flex items-center gap-1.5 overflow-x-auto py-2 scrollbar-none">
              {tabs.map((t) => {
                const Icon = t.icon;
                return (
                  <Link
                    key={t.to}
                    to={t.to as any}
                    activeOptions={{ exact: t.to === "/admin" }}
                    className="group inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-all hover:bg-muted/70 hover:text-foreground [&.active]:bg-primary [&.active]:text-primary-foreground [&.active]:shadow-xs"
                    activeProps={{ className: "active" }}
                  >
                    <Icon className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100 group-[.active]:opacity-100 group-[.active]:text-primary-foreground transition-opacity" />
                    <span>{t.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-6">
        {err && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{err}</span>
            </div>
            <button
              onClick={() => setErr(null)}
              className="text-xs font-medium underline hover:no-underline opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {loading && !me ? (
          <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <span>Loading admin console…</span>
            </div>
          </div>
        ) : (
          <Outlet />
        )}
      </main>
    </div>
  );
}
