import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Pencil, Save, Trash2, X, Plus, CheckSquare, Square } from "lucide-react";

export const Route = createFileRoute("/admin/buildings")({ staticData: { sitemap: false }, component: BuildingsPanel });

interface Campus {
  id: string;
  name: string;
}
interface Building {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  campusId: string;
  description?: string | null;
  /** Assigned automatically from the coordinate — not editable by hand. */
  geocode?: string | null;
  updatedAt: string;
}

const empty = { name: "", category: "Facility", lat: 0, lng: 0, description: "" };

export function BuildingsPanel() {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [campusId, setCampusId] = useState("");
  const [rows, setRows] = useState<Building[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Building>>({});
  const [creating, setCreating] = useState(false);
  const [newRow, setNewRow] = useState(empty);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkCampus, setBulkCampus] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const allSelected = useMemo(
    () => rows.length > 0 && rows.every((r) => selected.has(r.id)),
    [rows, selected],
  );
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)));

  useEffect(() => {
    api<Campus[]>("/campus")
      .then((c) => {
        setCampuses(c);
        if (c[0]) setCampusId(c[0].id);
      })
      .catch((e) => setErr(e.message));
  }, []);
  const reload = () => {
    if (campusId)
      api<Building[]>(`/buildings?campusId=${campusId}${q ? `&q=${encodeURIComponent(q)}` : ""}`)
        .then(setRows)
        .catch((e) => setErr(e.message));
  };
  useEffect(() => {
    reload();
  }, [campusId, q]);

  async function save(id: string) {
    try {
      await api(`/buildings/${id}`, { method: "PATCH", body: JSON.stringify(draft) });
      setEditing(null);
      setDraft({});
      reload();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  async function remove(id: string) {
    if (!confirm("Delete this building?")) return;
    try {
      await api(`/buildings/${id}`, { method: "DELETE" });
      reload();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function bulkApply(patch: Record<string, unknown>) {
    if (selected.size === 0) return;
    setBulkBusy(true);
    setErr(null);
    try {
      for (const id of selected) {
        await api(`/buildings/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      }
      setSelected(new Set());
      setBulkCategory("");
      setBulkCampus("");
      reload();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBulkBusy(false);
    }
  }
  async function bulkDelete() {
    if (selected.size === 0) return;
    if (!confirm(`Delete ${selected.size} building(s)?`)) return;
    setBulkBusy(true);
    setErr(null);
    try {
      for (const id of selected) await api(`/buildings/${id}`, { method: "DELETE" });
      setSelected(new Set());
      reload();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBulkBusy(false);
    }
  }

  async function create() {
    if (!campusId) return;
    try {
      await api("/buildings", {
        method: "POST",
        body: JSON.stringify({
          ...newRow,
          campusId,
          lat: Number(newRow.lat),
          lng: Number(newRow.lng),
        }),
      });
      setCreating(false);
      setNewRow(empty);
      reload();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Buildings</h2>
          <p className="text-sm text-muted-foreground">Create, edit and delete campus buildings.</p>
        </div>
        <div className="flex items-end gap-2">
          <label className="text-sm">
            <span className="mr-2 text-muted-foreground">Campus</span>
            <select
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              className="rounded-md border border-border bg-background px-2 py-1.5"
            >
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search…"
            className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
          <button
            onClick={() => setCreating((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
          >
            <Plus className="h-4 w-4" /> New
          </button>
        </div>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}

      {creating && (
        <div className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-5">
          <input
            placeholder="Name"
            value={newRow.name}
            onChange={(e) => setNewRow({ ...newRow, name: e.target.value })}
            className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
          <input
            placeholder="Category"
            value={newRow.category}
            onChange={(e) => setNewRow({ ...newRow, category: e.target.value })}
            className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
          <input
            type="number"
            step="any"
            placeholder="Lat"
            value={newRow.lat}
            onChange={(e) => setNewRow({ ...newRow, lat: Number(e.target.value) })}
            className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
          <input
            type="number"
            step="any"
            placeholder="Lng"
            value={newRow.lng}
            onChange={(e) => setNewRow({ ...newRow, lng: Number(e.target.value) })}
            className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          />
          <div className="flex gap-2">
            <button
              onClick={create}
              className="flex-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
            >
              Create
            </button>
            <button
              onClick={() => setCreating(false)}
              className="rounded-md border border-border px-3 py-1.5 text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {selected.size > 0 && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <span className="text-xs font-medium">{selected.size} selected</span>
          <input
            value={bulkCategory}
            onChange={(e) => setBulkCategory(e.target.value)}
            placeholder="New category…"
            className="rounded-md border border-border bg-background px-2 py-1 text-xs"
          />
          <button
            disabled={bulkBusy || !bulkCategory}
            onClick={() => bulkApply({ category: bulkCategory })}
            className="rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground disabled:opacity-50"
          >
            Apply category
          </button>
          <select
            value={bulkCampus}
            onChange={(e) => setBulkCampus(e.target.value)}
            className="rounded-md border border-border bg-background px-2 py-1 text-xs"
          >
            <option value="">Move to campus…</option>
            {campuses
              .filter((c) => c.id !== campusId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <button
            disabled={bulkBusy || !bulkCampus}
            onClick={() => bulkApply({ campusId: bulkCampus })}
            className="rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground disabled:opacity-50"
          >
            Move
          </button>
          <button
            disabled={bulkBusy}
            onClick={bulkDelete}
            className="ml-auto rounded-md border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
          >
            Delete selected
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="rounded-md border border-border px-2 py-1 text-xs"
          >
            Clear
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="w-8 px-2 py-2">
                <button onClick={toggleAll} className="text-muted-foreground hover:text-foreground">
                  {allSelected ? (
                    <CheckSquare className="h-4 w-4" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>
              </th>
              <th className="px-3 py-2 text-left">Name</th>
              <th className="px-3 py-2 text-left">Category</th>
              <th className="px-3 py-2 text-right">Lat</th>
              <th className="px-3 py-2 text-right">Lng</th>
              <th className="px-3 py-2 text-left">Cell (auto)</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const isE = editing === b.id;
              const sel = selected.has(b.id);
              return (
                <tr key={b.id} className={`border-t border-border ${sel ? "bg-primary/5" : ""}`}>
                  <td className="px-2 py-2 text-center">
                    <button
                      onClick={() => toggle(b.id)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      {sel ? (
                        <CheckSquare className="h-4 w-4 text-primary" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                  </td>

                  <td className="px-3 py-2">
                    {isE ? (
                      <input
                        defaultValue={b.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        className="w-full rounded border border-border bg-background px-2 py-1 text-sm"
                      />
                    ) : (
                      b.name
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {isE ? (
                      <input
                        defaultValue={b.category}
                        onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                        className="w-full rounded border border-border bg-background px-2 py-1 text-sm"
                      />
                    ) : (
                      <span className="text-muted-foreground">{b.category}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs">
                    {isE ? (
                      <input
                        type="number"
                        step="any"
                        defaultValue={b.lat}
                        onChange={(e) => setDraft({ ...draft, lat: Number(e.target.value) })}
                        className="w-28 rounded border border-border bg-background px-2 py-1 text-right text-xs"
                      />
                    ) : (
                      b.lat.toFixed(5)
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs">
                    {isE ? (
                      <input
                        type="number"
                        step="any"
                        defaultValue={b.lng}
                        onChange={(e) => setDraft({ ...draft, lng: Number(e.target.value) })}
                        className="w-28 rounded border border-border bg-background px-2 py-1 text-right text-xs"
                      />
                    ) : (
                      b.lng.toFixed(5)
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {b.geocode ? (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary">
                        {b.geocode}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Off-grid</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {isE ? (
                      <div className="inline-flex gap-1">
                        <button
                          onClick={() => save(b.id)}
                          className="rounded p-1 text-primary hover:bg-primary/10"
                        >
                          <Save className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => {
                            setEditing(null);
                            setDraft({});
                          }}
                          className="rounded p-1 text-muted-foreground hover:bg-muted"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex gap-1">
                        <button
                          onClick={() => {
                            setEditing(b.id);
                            setDraft({});
                          }}
                          className="rounded p-1 text-muted-foreground hover:bg-muted"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => remove(b.id)}
                          className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  No buildings yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
