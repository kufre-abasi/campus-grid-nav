import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { backfillCampus, populateCellLabels } from "@/lib/auto-geocode";

export const Route = createFileRoute("/admin/grids")({ component: GridsPage });

interface Grid {
  id: string;
  campusId: string;
  geocode: string;
  row: number;
  col: number;
  centerLat: number;
  centerLng: number;
  label?: string | null;
  notes?: string | null;
  version: number;
  updatedAt: string;
}
interface AuditRow {
  id: string;
  action: string;
  ts: string;
  diff?: any;
  actor?: any;
}

function GridsPage() {
  const [campusId, setCampusId] = useState("");
  const [grids, setGrids] = useState<Grid[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<Grid | null>(null);
  const [history, setHistory] = useState<AuditRow[] | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);

  const load = () => {
    if (!campusId) return;
    api<Grid[]>(`/grids?campusId=${encodeURIComponent(campusId)}`)
      .then(setGrids)
      .catch((e) => setErr(e.message));
  };
  useEffect(() => {
    load();
  }, [campusId]);

  async function save() {
    if (!editing) return;
    await api(`/grids/${editing.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        label: editing.label,
        notes: editing.notes,
        centerLat: editing.centerLat,
        centerLng: editing.centerLng,
      }),
    });
    setEditing(null);
    await load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this grid cell?")) return;
    await api(`/grids/${id}`, { method: "DELETE" });
    await load();
  }

  async function openHistory(id: string) {
    setHistoryFor(id);
    const h = await api<AuditRow[]>(`/grids/${id}/history`);
    setHistory(h);
  }

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold">Grids</h2>
          <p className="text-sm text-muted-foreground">Edit cells and browse version history.</p>
        </div>
        <label className="text-sm">
          <span className="mr-2 text-muted-foreground">Campus ID</span>
          <input
            value={campusId}
            onChange={(e) => setCampusId(e.target.value)}
            placeholder="cmp_..."
            className="rounded-md border border-border bg-background px-2 py-1.5"
          />
        </label>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Geocode</th>
              <th className="px-3 py-2 text-right">Row/Col</th>
              <th className="px-3 py-2 text-right">Center</th>
              <th className="px-3 py-2 text-left">Label</th>
              <th className="px-3 py-2 text-right">v</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {grids.map((g) => (
              <tr key={g.id} className="border-t border-border">
                <td className="px-3 py-2 font-mono">{g.geocode}</td>
                <td className="px-3 py-2 text-right">
                  {g.row}/{g.col}
                </td>
                <td className="px-3 py-2 text-right font-mono text-xs">
                  {g.centerLat.toFixed(5)}, {g.centerLng.toFixed(5)}
                </td>
                <td className="px-3 py-2">{g.label ?? "—"}</td>
                <td className="px-3 py-2 text-right">{g.version}</td>
                <td className="px-3 py-2 text-right space-x-2">
                  <button
                    onClick={() => setEditing(g)}
                    className="text-xs text-primary hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => openHistory(g.id)}
                    className="text-xs text-muted-foreground hover:underline"
                  >
                    History
                  </button>
                  <button
                    onClick={() => remove(g.id)}
                    className="text-xs text-destructive hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {grids.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  {campusId ? "No grids." : "Enter a campus ID to load grids."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold mb-4">Edit {editing.geocode}</h3>
            <div className="space-y-3 text-sm">
              <label className="block">
                <span className="text-muted-foreground">Label</span>
                <input
                  value={editing.label ?? ""}
                  onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                />
              </label>
              <label className="block">
                <span className="text-muted-foreground">Notes</span>
                <textarea
                  value={editing.notes ?? ""}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                  rows={3}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-muted-foreground">Lat</span>
                  <input
                    type="number"
                    step="0.00001"
                    value={editing.centerLat}
                    onChange={(e) =>
                      setEditing({ ...editing, centerLat: parseFloat(e.target.value) })
                    }
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-muted-foreground">Lng</span>
                  <input
                    type="number"
                    step="0.00001"
                    value={editing.centerLng}
                    onChange={(e) =>
                      setEditing({ ...editing, centerLng: parseFloat(e.target.value) })
                    }
                    className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5"
                  />
                </label>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setEditing(null)}
                className="text-sm px-3 py-1.5 rounded-md hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={save}
                className="text-sm px-4 py-1.5 rounded-md bg-primary text-primary-foreground"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {historyFor && history && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            setHistoryFor(null);
            setHistory(null);
          }}
        >
          <div
            className="w-full max-w-2xl max-h-[80vh] overflow-auto rounded-2xl border border-border bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold mb-4">Version history</h3>
            <ol className="space-y-2 text-sm">
              {history.map((h) => (
                <li key={h.id} className="rounded-md border border-border p-3">
                  <div className="flex justify-between text-xs text-muted-foreground mb-1">
                    <span>{h.action}</span>
                    <span>{new Date(h.ts).toLocaleString()}</span>
                  </div>
                  {h.diff ? (
                    <pre className="text-xs whitespace-pre-wrap">
                      {JSON.stringify(h.diff, null, 2)}
                    </pre>
                  ) : null}
                </li>
              ))}
              {history.length === 0 && <li className="text-muted-foreground">No history.</li>}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
