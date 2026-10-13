import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Download, RefreshCw, Search } from "lucide-react";

export const Route = createFileRoute("/admin/audit")({ staticData: { sitemap: false }, component: AuditPage });

interface AuditRow {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  diff?: unknown;
  ts: string;
  actor?: { email: string; displayName?: string | null } | null;
}

function withinDays(ts: string, days: number) {
  if (days <= 0) return true;
  return Date.now() - new Date(ts).getTime() <= days * 24 * 3600 * 1000;
}

function AuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");
  const [days, setDays] = useState(7);
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = () => {
    const qs = entity ? `?entity=${encodeURIComponent(entity)}` : "";
    api<AuditRow[]>(`/orgs/current/audit${qs}`)
      .then(setRows)
      .catch((e) => setErr(e.message));
  };
  useEffect(load, [entity]);

  const entities = useMemo(() => Array.from(new Set(rows.map((r) => r.entity))), [rows]);
  const actions = useMemo(() => Array.from(new Set(rows.map((r) => r.action))), [rows]);

  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (!withinDays(r.ts, days)) return false;
        if (action && r.action !== action) return false;
        if (q) {
          const s = q.toLowerCase();
          const hay =
            `${r.action} ${r.entity} ${r.entityId ?? ""} ${r.actor?.email ?? ""} ${r.actor?.displayName ?? ""}`.toLowerCase();
          if (!hay.includes(s)) return false;
        }
        return true;
      }),
    [rows, days, action, q],
  );

  function download(name: string, mime: string, body: string) {
    const url = URL.createObjectURL(new Blob([body], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }
  function exportCsv() {
    // Full CSV including a serialized diff column so downstream tools get the
    // change payload alongside the metadata.
    const header = ["timestamp", "actor", "action", "entity", "entityId", "diff"];
    const body = filtered.map((r) => [
      new Date(r.ts).toISOString(),
      r.actor?.email ?? "system",
      r.action,
      r.entity,
      r.entityId ?? "",
      r.diff ? JSON.stringify(r.diff) : "",
    ]);
    const csv = [header, ...body]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    download(`audit-${Date.now()}.csv`, "text/csv", csv);
  }
  function exportJson() {
    download(`audit-${Date.now()}.json`, "application/json", JSON.stringify(filtered, null, 2));
  }
  async function copyDiff(row: AuditRow) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(row.diff, null, 2));
    } catch {
      /* ignore */
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold">Audit log</h2>
          <p className="text-sm text-muted-foreground">
            Every change made in your workspace · {filtered.length} of {rows.length} shown.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <button
            onClick={load}
            className="rounded-md border border-border p-2 hover:bg-muted"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
          >
            <Download className="h-4 w-4" /> CSV
          </button>
          <button
            onClick={exportJson}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
          >
            <Download className="h-4 w-4" /> JSON
          </button>
        </div>
      </div>

      <div className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_repeat(3,auto)]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search actor, id…"
            className="w-full rounded-md border border-border bg-background pl-8 pr-2 py-1.5 text-sm"
          />
        </div>
        <select
          value={entity}
          onChange={(e) => setEntity(e.target.value)}
          className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        >
          <option value="">All entities</option>
          {entities.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        >
          <option value="">All actions</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        >
          <option value={1}>Last 24h</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={0}>All time</option>
        </select>
      </div>

      {err && <p className="text-sm text-destructive">{err}</p>}

      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">When</th>
              <th className="px-3 py-2 text-left">Actor</th>
              <th className="px-3 py-2 text-left">Action</th>
              <th className="px-3 py-2 text-left">Entity</th>
              <th className="px-3 py-2 text-left">ID</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <FragmentRow
                key={r.id}
                r={r}
                open={openId === r.id}
                onToggle={() => setOpenId(openId === r.id ? null : r.id)}
                onCopy={() => copyDiff(r)}
                onExport={() =>
                  download(`audit-${r.id}.json`, "application/json", JSON.stringify(r, null, 2))
                }
              />
            ))}

            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  No activity matches your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function actionColor(action: string) {
  if (action.endsWith(".create")) return "text-emerald-600 dark:text-emerald-400";
  if (action.endsWith(".update")) return "text-blue-600 dark:text-blue-400";
  if (action.endsWith(".delete")) return "text-destructive";
  return "text-foreground";
}

function FragmentRow({
  r,
  open,
  onToggle,
  onCopy,
  onExport,
}: {
  r: AuditRow;
  open: boolean;
  onToggle: () => void;
  onCopy: () => void;
  onExport: () => void;
}) {
  return (
    <>
      <tr className="border-t border-border">
        <td className="px-3 py-2 whitespace-nowrap">{new Date(r.ts).toLocaleString()}</td>
        <td className="px-3 py-2">{r.actor?.displayName ?? r.actor?.email ?? "system"}</td>
        <td className={`px-3 py-2 font-mono text-xs ${actionColor(r.action)}`}>{r.action}</td>
        <td className="px-3 py-2">{r.entity}</td>
        <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.entityId ?? "—"}</td>
        <td className="px-3 py-2 text-right">
          {r.diff ? (
            <button onClick={onToggle} className="text-xs text-primary hover:underline">
              {open ? "Hide" : "View diff"}
            </button>
          ) : null}
        </td>
      </tr>
      {open && (
        <tr className="border-t border-border/50 bg-muted/30">
          <td colSpan={6} className="px-3 py-2">
            <div className="mb-1 flex items-center gap-2 text-[11px]">
              <button
                onClick={onCopy}
                className="rounded border border-border bg-background px-2 py-0.5 hover:bg-muted"
              >
                Copy JSON
              </button>
              <button
                onClick={onExport}
                className="rounded border border-border bg-background px-2 py-0.5 hover:bg-muted"
              >
                Export row
              </button>
            </div>
            <pre className="max-h-72 overflow-auto text-xs whitespace-pre-wrap">
              {JSON.stringify(r.diff, null, 2)}
            </pre>
          </td>
        </tr>
      )}
    </>
  );
}
