import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

const API = (import.meta.env.VITE_API_URL as string) ?? 'http://localhost:3000';

export const Route = createFileRoute('/admin/imports')({ component: Imports });

type Kind = 'GRIDS' | 'BUILDINGS' | 'FEATURES';

interface Job {
  id: string; kind: Kind; status: string; filename?: string;
  totalRows: number; createdCount: number; updatedCount: number; errorCount: number;
  createdAt: string; errors?: { row: number; message: string }[] | null;
}

function auth() { return { Authorization: `Bearer ${localStorage.getItem('accessToken') ?? ''}` }; }

function Imports() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [kind, setKind] = useState<Kind>('GRIDS');
  const [campusId, setCampusId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const reload = () =>
    fetch(`${API}/imports`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : []))
      .then(setJobs)
      .catch(() => setJobs([]));

  useEffect(() => { reload(); }, []);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !campusId) { setErr('Pick a file and campusId'); return; }
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await fetch(`${API}/imports/${kind.toLowerCase()}?campusId=${encodeURIComponent(campusId)}`, {
        method: 'POST', headers: auth(), body: fd,
      });
      if (!r.ok) throw new Error(await r.text());
      await reload();
      setFile(null);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Bulk import</h2>
        <p className="text-sm text-muted-foreground">Upload an Excel (.xlsx) file. The system parses, validates and applies rows individually.</p>
      </div>

      <form onSubmit={upload} className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">Kind</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="rounded-md border border-border bg-background px-2 py-1.5">
              <option value="GRIDS">Grids</option>
              <option value="BUILDINGS">Buildings</option>
              <option value="FEATURES">Features (WKT)</option>
            </select>
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">Campus ID</span>
            <input value={campusId} onChange={(e) => setCampusId(e.target.value)} className="rounded-md border border-border bg-background px-2 py-1.5" placeholder="cmp_..." />
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">File</span>
            <input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <button disabled={busy} className="rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60">
            {busy ? 'Uploading…' : 'Upload'}
          </button>
          <a href={`${API}/imports/templates/${kind.toLowerCase()}`} className="text-sm text-primary underline">Download template</a>
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
      </form>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">When</th>
              <th className="px-3 py-2 text-left">Kind</th>
              <th className="px-3 py-2 text-left">File</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="px-3 py-2 text-right">Created</th>
              <th className="px-3 py-2 text-right">Updated</th>
              <th className="px-3 py-2 text-right">Errors</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id} className="border-t border-border">
                <td className="px-3 py-2">{new Date(j.createdAt).toLocaleString()}</td>
                <td className="px-3 py-2">{j.kind}</td>
                <td className="px-3 py-2">{j.filename ?? '—'}</td>
                <td className="px-3 py-2">{j.status}</td>
                <td className="px-3 py-2 text-right">{j.createdCount}</td>
                <td className="px-3 py-2 text-right">{j.updatedCount}</td>
                <td className="px-3 py-2 text-right">{j.errorCount}</td>
              </tr>
            ))}
            {jobs.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">No imports yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
