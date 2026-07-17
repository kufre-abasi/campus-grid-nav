import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export const Route = createFileRoute("/admin/features")({ component: FeaturesPage });

interface Feature { id: string; name: string; type: string; category: string; updatedAt: string }

function FeaturesPage() {
  const [rows, setRows] = useState<Feature[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<Feature[]>("/features").then(setRows).catch((e) => setErr(e.message)); }, []);
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Features</h2>
        <p className="text-sm text-muted-foreground">Points, lines and polygons imported from Excel or the map editor.</p>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Name</th>
              <th className="px-3 py-2 text-left">Type</th>
              <th className="px-3 py-2 text-left">Category</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.id} className="border-t border-border">
                <td className="px-3 py-2">{f.name}</td>
                <td className="px-3 py-2">{f.type}</td>
                <td className="px-3 py-2 text-muted-foreground">{f.category}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">No features yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
