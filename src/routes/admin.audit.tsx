import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";

export const Route = createFileRoute("/admin/audit")({ component: AuditPage });

interface AuditRow {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  diff?: unknown;
  ts: string;
  actor?: { email: string; displayName?: string | null } | null;
}

function AuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [entity, setEntity] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = () => {
    const qs = entity ? `?entity=${encodeURIComponent(entity)}` : "";
    api<AuditRow[]>(`/orgs/current/audit${qs}`).then(setRows).catch((e) => setErr(e.message));
  };
  useEffect(() => { load(); }, [entity]);

  const entities = useMemo(() => Array.from(new Set(rows.map((r) => r.entity))), [rows]);

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold">Audit log</h2>
          <p className="text-sm text-muted-foreground">Every change made in your workspace.</p>
        </div>
        <label className="text-sm">
          <span className="mr-2 text-muted-foreground">Filter entity</span>
          <select value={entity} onChange={(e) => setEntity(e.target.value)}
            className="rounded-md border border-border bg-background px-2 py-1.5">
            <option value="">All</option>
            {entities.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </label>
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
            {rows.map((r) => (
              <>
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-2 whitespace-nowrap">{new Date(r.ts).toLocaleString()}</td>
                  <td className="px-3 py-2">{r.actor?.displayName ?? r.actor?.email ?? "system"}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.action}</td>
                  <td className="px-3 py-2">{r.entity}</td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.entityId ?? "—"}</td>
                  <td className="px-3 py-2 text-right">
                    {r.diff ? (
                      <button onClick={() => setOpenId(openId === r.id ? null : r.id)}
                        className="text-xs text-primary hover:underline">
                        {openId === r.id ? "Hide" : "View diff"}
                      </button>
                    ) : null}
                  </td>
                </tr>
                {openId === r.id && (
                  <tr key={r.id + "-diff"} className="border-t border-border/50 bg-muted/30">
                    <td colSpan={6} className="px-3 py-2">
                      <pre className="max-h-72 overflow-auto text-xs whitespace-pre-wrap">
                        {JSON.stringify(r.diff, null, 2)}
                      </pre>
                    </td>
                  </tr>
                )}
              </>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No activity yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
