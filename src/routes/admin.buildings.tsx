import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export const Route = createFileRoute("/admin/buildings")({ component: BuildingsPage });

interface Building { id: string; name: string; category: string; lat: number; lng: number; updatedAt: string }

function BuildingsPage() {
  const [rows, setRows] = useState<Building[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<Building[]>("/buildings").then(setRows).catch((e) => setErr(e.message)); }, []);
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Buildings</h2>
        <p className="text-sm text-muted-foreground">Use Imports to bulk load — inline editing coming soon.</p>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Name</th>
              <th className="px-3 py-2 text-left">Category</th>
              <th className="px-3 py-2 text-right">Lat</th>
              <th className="px-3 py-2 text-right">Lng</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id} className="border-t border-border">
                <td className="px-3 py-2">{b.name}</td>
                <td className="px-3 py-2 text-muted-foreground">{b.category}</td>
                <td className="px-3 py-2 text-right font-mono text-xs">{b.lat.toFixed(5)}</td>
                <td className="px-3 py-2 text-right font-mono text-xs">{b.lng.toFixed(5)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No buildings yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
