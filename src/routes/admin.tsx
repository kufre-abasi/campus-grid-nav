import { createFileRoute, Link, Outlet, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/admin')({
  beforeLoad: () => {
    // Client-side gate: real auth check happens against /auth/me on load.
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('accessToken');
      if (!token) throw redirect({ to: '/' });
    }
  },
  head: () => ({
    meta: [
      { title: 'Admin · GeoGrid Campus' },
      { name: 'description', content: 'Manage members, campuses, grids, buildings and bulk imports.' },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const tabs = [
    { to: '/admin', label: 'Dashboard' },
    { to: '/admin/members', label: 'Members' },
    { to: '/admin/imports', label: 'Imports' },
    { to: '/admin/grids', label: 'Grids' },
    { to: '/admin/buildings', label: 'Buildings' },
    { to: '/admin/features', label: 'Features' },
  ];
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">← Map</Link>
          <h1 className="text-lg font-semibold">Admin</h1>
        </div>
        <nav className="mx-auto max-w-6xl overflow-x-auto px-4">
          <ul className="flex gap-1 pb-1">
            {tabs.map((t) => (
              <li key={t.to}>
                <Link
                  to={t.to as any}
                  activeOptions={{ exact: t.to === '/admin' }}
                  className="inline-flex rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground [&.active]:bg-primary [&.active]:text-primary-foreground"
                  activeProps={{ className: 'active' }}
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
