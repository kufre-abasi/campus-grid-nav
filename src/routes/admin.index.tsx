import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

const API = (import.meta.env.VITE_API_URL as string) ?? 'http://localhost:3000';

export const Route = createFileRoute('/admin/')({
  component: Dashboard,
});

interface Stats { campuses: number; buildings: number; features: number; grids: number; members: number; imports: number; }

function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    fetch(`${API}/orgs/current/stats`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.statusText)))
      .then(setStats)
      .catch((e) => setErr(String(e)));
  }, []);
  if (err) return <p className="text-sm text-destructive">Failed to load: {err}</p>;
  if (!stats) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const cards: [string, number][] = [
    ['Campuses', stats.campuses], ['Grid cells', stats.grids], ['Buildings', stats.buildings],
    ['Features', stats.features], ['Members', stats.members], ['Imports', stats.imports],
  ];
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">Overview</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cards.map(([label, n]) => (
          <div key={label} className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
            <div className="mt-1 text-2xl font-semibold">{n}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
