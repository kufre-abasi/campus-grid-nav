import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Pencil, Plus, Save, Trash2, X } from "lucide-react";

interface Campus {
  id: string;
  name: string;
}
interface Building {
  id: string;
  name: string;
  code?: string | null;
}
interface Room {
  id: string;
  name: string;
  code?: string | null;
  floor?: string | null;
  category: string;
  faculty?: string | null;
  department?: string | null;
  capacity?: number | null;
  buildingId?: string | null;
  campusId: string;
  /** Assigned automatically from the building's coordinate. */
  geocode?: string | null;
  updatedAt: string;
}

const empty = {
  name: "",
  category: "office",
  floor: "",
  faculty: "",
  department: "",
  capacity: "",
  buildingId: "",
};

/** Offices, lecture halls and other rooms captured inside a building. */
export default function RoomsPanel() {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [campusId, setCampusId] = useState("");
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [rows, setRows] = useState<Room[]>([]);
  const [q, setQ] = useState("");
  const [buildingFilter, setBuildingFilter] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newRow, setNewRow] = useState({ ...empty });
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Room>>({});

  useEffect(() => {
    api<Campus[]>("/campus")
      .then((c) => {
        setCampuses(c);
        if (c[0]) setCampusId(c[0].id);
      })
      .catch((e) => setErr((e as Error).message));
  }, []);

  const load = () => {
    if (!campusId) return;
    Promise.all([
      api<Room[]>(`/rooms?campusId=${campusId}`),
      api<Building[]>(`/buildings?campusId=${campusId}`),
    ])
      .then(([r, b]) => {
        setRows(r);
        setBuildings(b);
      })
      .catch((e) => setErr((e as Error).message));
  };
  useEffect(load, [campusId]);

  const byId = useMemo(() => new Map(buildings.map((b) => [b.id, b])), [buildings]);
  const visible = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!buildingFilter || r.buildingId === buildingFilter) &&
          (!q ||
            [r.name, r.department, r.faculty, r.floor, byId.get(r.buildingId ?? "")?.name]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(q.toLowerCase()))),
      ),
    [rows, q, buildingFilter, byId],
  );

  async function create() {
    try {
      await api("/rooms", {
        method: "POST",
        body: JSON.stringify({
          campusId,
          name: newRow.name,
          category: newRow.category || "office",
          floor: newRow.floor || null,
          faculty: newRow.faculty || null,
          department: newRow.department || null,
          capacity: newRow.capacity ? Number(newRow.capacity) : null,
          buildingId: newRow.buildingId || null,
        }),
      });
      setNewRow({ ...empty });
      setCreating(false);
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function save(id: string) {
    try {
      await api(`/rooms/${id}`, { method: "PATCH", body: JSON.stringify(draft) });
      setEditing(null);
      setDraft({});
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this office?")) return;
    await api(`/rooms/${id}`, { method: "DELETE" });
    load();
  }

  const input = "rounded-md border border-border bg-background px-2 py-1 text-sm";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          <span className="mb-1 text-muted-foreground">Campus / region</span>
          <select value={campusId} onChange={(e) => setCampusId(e.target.value)} className={input}>
            {campuses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-sm">
          <span className="mb-1 text-muted-foreground">Building</span>
          <select
            value={buildingFilter}
            onChange={(e) => setBuildingFilter(e.target.value)}
            className={input}
          >
            <option value="">All buildings</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-sm">
          <span className="mb-1 text-muted-foreground">Search</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Office, department…"
            className={input}
          />
        </label>
        <button
          onClick={() => setCreating((v) => !v)}
          className="ml-auto inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
        >
          <Plus className="h-4 w-4" /> New office
        </button>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}

      {creating && (
        <div className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-3">
          <input
            placeholder="Office name"
            value={newRow.name}
            onChange={(e) => setNewRow({ ...newRow, name: e.target.value })}
            className={input}
          />
          <select
            value={newRow.buildingId}
            onChange={(e) => setNewRow({ ...newRow, buildingId: e.target.value })}
            className={input}
          >
            <option value="">Building…</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            placeholder="Floor"
            value={newRow.floor}
            onChange={(e) => setNewRow({ ...newRow, floor: e.target.value })}
            className={input}
          />
          <input
            placeholder="Category (office, lecture hall…)"
            value={newRow.category}
            onChange={(e) => setNewRow({ ...newRow, category: e.target.value })}
            className={input}
          />
          <input
            placeholder="Faculty"
            value={newRow.faculty}
            onChange={(e) => setNewRow({ ...newRow, faculty: e.target.value })}
            className={input}
          />
          <input
            placeholder="Department"
            value={newRow.department}
            onChange={(e) => setNewRow({ ...newRow, department: e.target.value })}
            className={input}
          />
          <div className="sm:col-span-3 flex gap-2">
            <button
              onClick={create}
              disabled={!newRow.name}
              className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50"
            >
              Save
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

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Office</th>
              <th className="px-3 py-2 text-left">Building</th>
              <th className="px-3 py-2 text-left">Floor</th>
              <th className="px-3 py-2 text-left">Department</th>
              <th className="px-3 py-2 text-left">Cell</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visible.map((r) =>
              editing === r.id ? (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-2">
                    <input
                      value={draft.name ?? r.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className={input}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={draft.buildingId ?? r.buildingId ?? ""}
                      onChange={(e) => setDraft({ ...draft, buildingId: e.target.value })}
                      className={input}
                    >
                      <option value="">—</option>
                      {buildings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={draft.floor ?? r.floor ?? ""}
                      onChange={(e) => setDraft({ ...draft, floor: e.target.value })}
                      className={input}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={draft.department ?? r.department ?? ""}
                      onChange={(e) => setDraft({ ...draft, department: e.target.value })}
                      className={input}
                    />
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{r.geocode ?? "—"}</td>
                  <td className="px-3 py-2 text-right">
                    <button onClick={() => save(r.id)} className="p-1 text-primary">
                      <Save className="h-4 w-4" />
                    </button>
                    <button onClick={() => setEditing(null)} className="p-1 text-muted-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.name}</div>
                    {r.faculty && <div className="text-xs text-muted-foreground">{r.faculty}</div>}
                  </td>
                  <td className="px-3 py-2">{byId.get(r.buildingId ?? "")?.name ?? "—"}</td>
                  <td className="px-3 py-2">{r.floor ?? "—"}</td>
                  <td className="px-3 py-2">{r.department ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {r.geocode ?? <span className="text-muted-foreground">Off-grid</span>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => {
                        setEditing(r.id);
                        setDraft({});
                      }}
                      className="p-1 text-muted-foreground hover:text-foreground"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => remove(r.id)} className="p-1 text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ),
            )}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
                  No offices yet — add one or upload a survey sheet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        {visible.length} office(s). Offices are searchable by visitors and sit in the same grid cell
        as their building.
      </p>
    </section>
  );
}
