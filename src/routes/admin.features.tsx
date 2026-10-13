import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Eye, Trash2, X } from "lucide-react";

export const Route = createFileRoute("/admin/features")({ staticData: { sitemap: false }, component: FeaturesPanel });

interface Campus {
  id: string;
  name: string;
}
interface Feature {
  id: string;
  name: string;
  type: "POINT" | "LINE" | "POLYGON";
  category: string;
  campusId: string;
  geojson: any;
  createdBy?: string | null;
  updatedAt: string;
}

export function FeaturesPanel() {
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [campusId, setCampusId] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [rows, setRows] = useState<Feature[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<Feature | null>(null);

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
      api<Feature[]>(`/features?campusId=${campusId}`)
        .then(setRows)
        .catch((e) => setErr(e.message));
  };
  useEffect(() => {
    reload();
  }, [campusId]);

  async function remove(id: string) {
    if (!confirm("Delete this feature?")) return;
    try {
      await api(`/features/${id}`, { method: "DELETE" });
      reload();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const filtered = typeFilter ? rows.filter((r) => r.type === typeFilter) : rows;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Features</h2>
          <p className="text-sm text-muted-foreground">
            Points, lines and polygons — draw new ones in the{" "}
            <a href="/admin/editor" className="text-primary underline">
              map editor
            </a>
            .
          </p>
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
          <label className="text-sm">
            <span className="mr-2 text-muted-foreground">Type</span>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-md border border-border bg-background px-2 py-1.5"
            >
              <option value="">All</option>
              <option value="POINT">Point</option>
              <option value="LINE">Line</option>
              <option value="POLYGON">Polygon</option>
            </select>
          </label>
        </div>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Name</th>
              <th className="px-3 py-2 text-left">Type</th>
              <th className="px-3 py-2 text-left">Category</th>
              <th className="px-3 py-2 text-left">Updated</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((f) => (
              <tr key={f.id} className="border-t border-border">
                <td className="px-3 py-2">{f.name}</td>
                <td className="px-3 py-2">
                  <span className="rounded bg-muted px-1.5 py-0.5 text-xs">
                    {f.type.toLowerCase()}
                  </span>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{f.category}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {new Date(f.updatedAt).toLocaleString()}
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex gap-1">
                    <button
                      onClick={() => setView(f)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => remove(f.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  No features yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {view && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setView(null)}
        >
          <div
            className="w-full max-w-2xl rounded-lg border border-border bg-card p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="font-semibold">{view.name}</h3>
                <p className="text-xs text-muted-foreground">
                  {view.type.toLowerCase()} · {view.category}
                </p>
              </div>
              <button onClick={() => setView(null)} className="rounded p-1 hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">
              {JSON.stringify(view.geojson, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
