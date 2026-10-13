import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export const Route = createFileRoute("/admin/")({ staticData: { sitemap: false }, component: Dashboard });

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

function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<AuditRow[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<Stats>("/orgs/current/stats"),
      api<AuditRow[]>("/orgs/current/audit?take=10").catch(() => []),
    ])
      .then(([s, r]) => {
        setStats(s);
        setRecent(r);
      })
      .catch((e) => setErr(String(e.message ?? e)));
  }, []);

  if (err) return <p className="text-sm text-destructive">Failed to load: {err}</p>;
  if (!stats) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const cards: [string, number, string][] = [
    ["Campuses", stats.campuses, "cmp"],
    ["Grid cells", stats.grids, "grd"],
    ["Buildings", stats.buildings, "bld"],
    ["Features", stats.features, "ftr"],
    ["Members", stats.members, "mbr"],
    ["Imports", stats.imports, "imp"],
  ];

  return (
    <section className="space-y-6">
      <div>
        <h2 className="mb-4 text-xl font-semibold">Overview</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {cards.map(([label, n]) => (
            <div key={label} className="rounded-lg border border-border bg-card p-4">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
              <div className="mt-1 text-2xl font-semibold">{n}</div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Recent activity
        </h3>
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">When</th>
                <th className="px-3 py-2 text-left">Actor</th>
                <th className="px-3 py-2 text-left">Action</th>
                <th className="px-3 py-2 text-left">Entity</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                    {new Date(r.ts).toLocaleString()}
                  </td>
                  <td className="px-3 py-2">
                    {r.actor?.displayName ?? r.actor?.email ?? "system"}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{r.action}</td>
                  <td className="px-3 py-2">{r.entity}</td>
                </tr>
              ))}
              {recent.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                    No activity yet. Try running an import.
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
