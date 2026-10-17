import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  FileCode,
  FileText,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  User,
} from "lucide-react";

export const Route = createFileRoute("/admin/audit")({
  staticData: { sitemap: false },
  component: AuditPage,
});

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

function actionBadgeClass(action: string) {
  const act = action.toLowerCase();
  if (act.includes("create") || act.includes("add") || act.includes("insert")) {
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
  }
  if (act.includes("update") || act.includes("edit") || act.includes("patch")) {
    return "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30";
  }
  if (act.includes("delete") || act.includes("remove") || act.includes("drop")) {
    return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30";
  }
  if (act.includes("import") || act.includes("bulk") || act.includes("geocode")) {
    return "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30";
  }
  return "bg-secondary text-muted-foreground border-border/50";
}

function AuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");
  const [days, setDays] = useState(7);
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = () => {
    setRefreshing(true);
    const qs = entity ? `?entity=${encodeURIComponent(entity)}` : "";
    api<AuditRow[]>(`/orgs/current/audit${qs}`)
      .then(setRows)
      .catch((e) => setErr(e.message))
      .finally(() => setRefreshing(false));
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

  return (
    <section className="space-y-5">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <span>Security & Audit Trail</span>
            <span className="rounded-full bg-primary/15 text-primary px-2.5 py-0.5 text-xs font-semibold">
              {filtered.length} of {rows.length} records
            </span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Immutable log of state changes, authoring updates, and workspace mutations
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={load}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted/70 transition-all shadow-2xs"
            title="Refresh logs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-primary" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            onClick={exportCsv}
            disabled={!filtered.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/70 transition-all shadow-2xs disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-muted-foreground" />
            <span>CSV</span>
          </button>
          <button
            onClick={exportJson}
            disabled={!filtered.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/70 transition-all shadow-2xs disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-muted-foreground" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* Filter and Query Controls */}
      <div className="rounded-xl border border-border/60 bg-card p-3.5 shadow-2xs">
        <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]">
          {/* Free Text Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter by actor email, entity ID, or action…"
              className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-1.5 text-xs placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          {/* Entity Filter */}
          <select
            value={entity}
            onChange={(e) => setEntity(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">All Entities ({entities.length})</option>
            {entities.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>

          {/* Action Filter */}
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">All Actions ({actions.length})</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          {/* Timeframe Filter */}
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value={1}>Last 24 Hours</option>
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={0}>All Time</option>
          </select>
        </div>
      </div>

      {err && <p className="text-xs text-destructive bg-destructive/10 p-2.5 rounded-lg border border-destructive/20">{err}</p>}

      {/* Audit Log Table */}
      <div className="overflow-hidden rounded-xl border border-border/50 bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/40">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Timestamp</th>
                <th className="px-4 py-3 text-left font-semibold">Operator</th>
                <th className="px-4 py-3 text-left font-semibold">Action</th>
                <th className="px-4 py-3 text-left font-semibold">Entity</th>
                <th className="px-4 py-3 text-left font-semibold">Entity ID</th>
                <th className="px-4 py-3 text-right font-semibold">Payload / Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filtered.map((r) => (
                <FragmentRow
                  key={r.id}
                  r={r}
                  open={openId === r.id}
                  onToggle={() => setOpenId(openId === r.id ? null : r.id)}
                  onExport={() =>
                    download(`audit-${r.id}.json`, "application/json", JSON.stringify(r, null, 2))
                  }
                />
              ))}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <ShieldAlert className="h-8 w-8 text-muted-foreground/40" />
                      <p className="font-semibold text-sm text-foreground">No audit logs found</p>
                      <p className="text-xs max-w-sm">
                        No activity records matched the selected query, entity, or time horizon.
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

function FragmentRow({
  r,
  open,
  onToggle,
  onExport,
}: {
  r: AuditRow;
  open: boolean;
  onToggle: () => void;
  onExport: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copyDiff() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(r.diff, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  const hasDiff = r.diff && Object.keys(r.diff as object).length > 0;

  return (
    <>
      <tr className="hover:bg-muted/20 transition-colors">
        {/* Timestamp */}
        <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <Clock className="h-3 w-3 opacity-60" />
            <span>{new Date(r.ts).toLocaleString()}</span>
          </div>
        </td>

        {/* Operator */}
        <td className="px-4 py-3 font-medium text-foreground">
          <div className="flex items-center gap-1.5">
            <User className="h-3 w-3 text-muted-foreground/70" />
            <span>{r.actor?.displayName ?? r.actor?.email ?? "Automated System"}</span>
          </div>
        </td>

        {/* Action badge */}
        <td className="px-4 py-3">
          <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold border ${actionBadgeClass(
              r.action,
            )}`}
          >
            {r.action}
          </span>
        </td>

        {/* Entity */}
        <td className="px-4 py-3 font-semibold text-foreground">{r.entity}</td>

        {/* Entity ID */}
        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
          {r.entityId ? (
            <span className="truncate max-w-[120px] block" title={r.entityId}>
              {r.entityId}
            </span>
          ) : (
            <span className="opacity-40">—</span>
          )}
        </td>

        {/* Diff action */}
        <td className="px-4 py-3 text-right">
          {hasDiff ? (
            <button
              onClick={onToggle}
              className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-secondary/50 px-2 py-1 text-xs font-medium text-primary hover:bg-secondary hover:text-primary transition-colors"
            >
              <FileCode className="h-3 w-3" />
              <span>{open ? "Hide Details" : "View Diff"}</span>
              {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          ) : (
            <span className="text-[11px] text-muted-foreground/50">No payload</span>
          )}
        </td>
      </tr>

      {/* Expanded Diff Viewer */}
      {open && (
        <tr className="bg-muted/30 border-t border-border/40">
          <td colSpan={6} className="p-3 sm:p-4">
            <div className="rounded-lg border border-border/60 bg-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/40 px-3 py-2 bg-muted/40">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  Mutation Payload & Diff Inspector
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={copyDiff}
                    className="inline-flex items-center gap-1 rounded border border-border/60 bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        <span>Copied JSON</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy JSON</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={onExport}
                    className="inline-flex items-center gap-1 rounded border border-border/60 bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    <Download className="h-3 w-3" />
                    <span>Export Entry</span>
                  </button>
                </div>
              </div>
              <pre className="max-h-72 overflow-auto p-3 text-[11px] font-mono leading-relaxed text-foreground bg-background/50">
                {JSON.stringify(r.diff, null, 2)}
              </pre>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
