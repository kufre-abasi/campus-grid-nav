import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  Activity,
  ArrowUpRight,
  Building2,
  Clock,
  GraduationCap,
  Grid3x3,
  MapPin,
  ShieldAlert,
  Sparkles,
  UploadCloud,
  Users,
} from "lucide-react";

export const Route = createFileRoute("/admin/")({
  staticData: { sitemap: false },
  component: Dashboard,
});

interface Stats {
  campuses: number;
  buildings: number;
  features: number;
  grids: number;
  members: number;
  imports: number;
}
interface AuditRow {
  id: string;
  action: string;
  entity: string;
  ts: string;
  actor?: { email: string; displayName?: string | null } | null;
}

function getActionBadge(action: string) {
  const act = action.toUpperCase();
  if (act.includes("CREATE") || act.includes("INSERT") || act.includes("ADD")) {
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
  }
  if (act.includes("DELETE") || act.includes("REMOVE")) {
    return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30";
  }
  if (act.includes("UPDATE") || act.includes("EDIT") || act.includes("MODIFY")) {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
  }
  if (act.includes("IMPORT") || act.includes("BULK") || act.includes("GEOCODE")) {
    return "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30";
  }
  return "bg-secondary text-muted-foreground border-border/50";
}

function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<AuditRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api<Stats>("/orgs/current/stats"),
      api<AuditRow[]>("/orgs/current/audit?take=8").catch(() => []),
    ])
      .then(([s, r]) => {
        setStats(s);
        setRecent(r);
      })
      .catch((e) => setErr(String(e.message ?? e)))
      .finally(() => setLoading(false));
  }, []);

  if (err) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-sm text-destructive">
        <p className="font-semibold">Failed to load organization statistics</p>
        <p className="mt-1 text-xs opacity-90">{err}</p>
      </div>
    );
  }

  if (loading || !stats) {
    return (
      <section className="space-y-6 animate-pulse">
        <div className="h-6 w-36 bg-muted/60 rounded" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl border border-border/50 bg-card/60 p-4" />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-border/50 bg-card/60" />
      </section>
    );
  }

  const cards = [
    {
      label: "Campuses",
      value: stats.campuses,
      href: "/admin/campuses",
      icon: GraduationCap,
      color: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
    {
      label: "Grid Cells",
      value: stats.grids,
      href: "/admin/grids",
      icon: Grid3x3,
      color: "text-teal-600 dark:text-teal-400 bg-teal-500/10 border-teal-500/20",
    },
    {
      label: "Buildings",
      value: stats.buildings,
      href: "/admin/data?tab=buildings",
      icon: Building2,
      color: "text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20",
    },
    {
      label: "Map Features",
      value: stats.features,
      href: "/admin/data?tab=features",
      icon: MapPin,
      color: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
    },
    {
      label: "Members",
      value: stats.members,
      href: "/admin/members",
      icon: Users,
      color: "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20",
    },
    {
      label: "Bulk Imports",
      value: stats.imports,
      href: "/admin/data?tab=import",
      icon: UploadCloud,
      color: "text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20",
    },
  ];

  return (
    <section className="space-y-6">
      {/* Header & Quick Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <span>Organization Overview</span>
            <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time geospatial assets, geocodes, and network telemetry
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/admin/editor"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-all"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Launch Editor</span>
          </Link>
          <Link
            to="/admin/data"
            search={{ tab: "import" }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/70 transition-all shadow-2xs"
          >
            <UploadCloud className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Upload Data</span>
          </Link>
        </div>
      </div>

      {/* Stats Cards Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              to={c.href as any}
              className="group relative flex flex-col justify-between rounded-xl border border-border/50 bg-card p-4 transition-all hover:border-primary/40 hover:shadow-xs shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-lg border ${c.color}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <div className="mt-3">
                <div className="text-xs font-medium text-muted-foreground">{c.label}</div>
                <div className="mt-0.5 text-2xl font-bold tracking-tight text-foreground">
                  {c.value.toLocaleString()}
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Recent Activity Table */}
      <div className="rounded-xl border border-border/50 bg-card shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/50 px-4 py-3 bg-muted/20">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Recent Activity & Changes
            </h3>
          </div>
          <Link
            to="/admin/audit"
            className="text-xs font-medium text-primary hover:underline flex items-center gap-1"
          >
            <span>Full Audit Log</span>
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/40">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Timestamp</th>
                <th className="px-4 py-2.5 text-left font-semibold">Operator</th>
                <th className="px-4 py-2.5 text-left font-semibold">Action</th>
                <th className="px-4 py-2.5 text-left font-semibold">Target Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {recent.map((r) => (
                <tr key={r.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground flex items-center gap-1.5">
                    <Clock className="h-3 w-3 opacity-60" />
                    <span>{new Date(r.ts).toLocaleString()}</span>
                  </td>
                  <td className="px-4 py-2.5 font-medium text-foreground">
                    {r.actor?.displayName ?? r.actor?.email ?? "Automated System"}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold border ${getActionBadge(
                        r.action,
                      )}`}
                    >
                      {r.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-muted-foreground truncate max-w-xs">
                    {r.entity}
                  </td>
                </tr>
              ))}
              {recent.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Sparkles className="h-6 w-6 text-muted-foreground/60" />
                      <p className="font-medium text-sm">No activity recorded yet</p>
                      <p className="text-xs max-w-sm">
                        Create a campus, draw building footprints, or upload spreadsheet records to
                        see real-time audit entries here.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
