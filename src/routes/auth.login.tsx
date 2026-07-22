import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { api, auth, API_URL } from "@/lib/api";

/** Hardcoded demo accounts — mirror backend/prisma/seed.ts. */
const DEMO_ACCOUNTS = [
  { role: "OWNER",  email: "owner@geogrid.local",  password: "owner123",  label: "Owner" },
  { role: "ADMIN",  email: "admin@geogrid.local",  password: "admin123",  label: "Admin" },
  { role: "EDITOR", email: "editor@geogrid.local", password: "editor123", label: "Editor" },
  { role: "VIEWER", email: "viewer@geogrid.local", password: "viewer123", label: "Viewer" },
] as const;

export const Route = createFileRoute("/auth/login")({
  head: () => ({
    meta: [
      { title: "Sign in · GeoGrid Campus" },
      { name: "description", content: "Sign in to manage your campus grids, buildings and imports." },
    ],
  }),
  component: LoginPage,
});


function LoginPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent, override?: { email: string; password: string }) {
    e.preventDefault();
    setBusy(true); setErr(null);
    const creds = override ?? { email, password };
    try {
      const path = mode === "login" || override ? "/auth/login" : "/auth/register";
      const body = mode === "login" || override
        ? { email: creds.email, password: creds.password }
        : { email, password, displayName: name };
      const res = await api<{ accessToken: string; refreshToken: string; orgId?: string }>(path, {
        method: "POST",
        body: JSON.stringify(body),
      });
      auth.setSession(res);
      nav({ to: "/admin" });
    } catch (e: any) {
      setErr(e.message ?? "Something went wrong");
    } finally { setBusy(false); }
  }

  function fill(a: typeof DEMO_ACCOUNTS[number]) {
    setMode("login");
    setEmail(a.email);
    setPassword(a.password);
  }


  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold">{mode === "login" ? "Welcome back" : "Create account"}</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {mode === "login" ? "Sign in to your workspace." : "Start your GeoGrid workspace."}
            </p>
          </div>
          <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">← Map</Link>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "register" && (
            <label className="block text-sm">
              <span className="text-muted-foreground">Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2" />
            </label>
          )}
          <label className="block text-sm">
            <span className="text-muted-foreground">Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2" />
          </label>
          <label className="block text-sm">
            <span className="text-muted-foreground">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6}
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2" />
          </label>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <button disabled={busy}
            className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <div className="mt-4 flex items-center gap-2">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>
        <a href={`${API_URL}/auth/google`}
          className="mt-4 flex w-full items-center justify-center rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-muted">
          Continue with Google
        </a>

        <div className="mt-6 rounded-lg border border-dashed border-border bg-muted/40 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Demo accounts</span>
            <span className="text-[10px] text-muted-foreground">click to sign in</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={busy}
                onClick={(e) => { fill(a); void submit(e as any, { email: a.email, password: a.password }); }}
                className="rounded-md border border-border bg-background px-2 py-1.5 text-left text-xs hover:bg-muted disabled:opacity-60"
              >
                <div className="font-medium">{a.label}</div>
                <div className="truncate text-[10px] text-muted-foreground">{a.email}</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">
            Passwords match the role (e.g. <code className="rounded bg-background px-1">admin123</code>). Seed with <code className="rounded bg-background px-1">npm run seed</code> in <code>backend/</code>.
          </p>
        </div>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "login" ? "New here?" : "Have an account?"}{" "}
          <button onClick={() => setMode(mode === "login" ? "register" : "login")}
            className="text-primary hover:underline">
            {mode === "login" ? "Create account" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}

