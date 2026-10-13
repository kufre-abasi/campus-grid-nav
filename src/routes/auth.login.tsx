import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { auth } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { DEMO_ACCOUNTS, ensureWorkspace, seedDemoAccounts } from "@/lib/workspace.functions";

export const Route = createFileRoute("/auth/login")({ staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Sign in · GeoGrid Campus" },
      {
        name: "description",
        content: "Sign in to manage your campus grids, buildings and imports.",
      },
      { property: "og:title", content: "Sign in · GeoGrid Campus" },
      {
        property: "og:description",
        content: "Access the GeoGrid admin workspace for campus geocoding and navigation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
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
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function finishSignIn() {
    auth.clear();
    const res = await ensureWorkspace();
    if (res?.orgId) auth.setOrg(res.orgId);
    nav({ to: "/admin" });
  }

  async function submit(e: React.FormEvent, override?: { email: string; password: string }) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setInfo(null);
    const creds = override ?? { email, password };
    try {
      if (mode === "register" && !override) {
        const { data, error } = await supabase.auth.signUp({
          email: creds.email,
          password: creds.password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: { display_name: name },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setInfo("Check your email to confirm your account, then sign in.");
          return;
        }
        await finishSignIn();
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: creds.email,
        password: creds.password,
      });
      if (error) throw error;
      await finishSignIn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function demoSignIn(a: (typeof DEMO_ACCOUNTS)[number]) {
    setMode("login");
    setEmail(a.email);
    setPassword(a.password);
    setBusy(true);
    setErr(null);
    setInfo(null);
    try {
      let { error } = await supabase.auth.signInWithPassword({
        email: a.email,
        password: a.password,
      });
      if (error) {
        // First run: provision the demo workspace, then retry.
        setInfo("Preparing demo workspace…");
        await seedDemoAccounts();
        ({ error } = await supabase.auth.signInWithPassword({
          email: a.email,
          password: a.password,
        }));
      }
      if (error) throw error;
      await finishSignIn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Demo sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setErr(null);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: `${window.location.origin}/auth/callback`,
    });
    if (result.error) {
      setErr(String(result.error));
      return;
    }
    if (result.redirected) return;
    await finishSignIn();
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold">
              {mode === "login" ? "Welcome back" : "Create account"}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {mode === "login" ? "Sign in to your workspace." : "Start your GeoGrid workspace."}
            </p>
          </div>
          <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
            ← Map
          </Link>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "register" && (
            <label className="block text-sm">
              <span className="text-muted-foreground">Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2"
              />
            </label>
          )}
          <label className="block text-sm">
            <span className="text-muted-foreground">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-muted-foreground">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2"
            />
          </label>
          {err && <p className="text-sm text-destructive">{err}</p>}
          {info && <p className="text-sm text-muted-foreground">{info}</p>}
          <button
            disabled={busy}
            className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <div className="mt-4 flex items-center gap-2">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>
        <button
          type="button"
          onClick={google}
          className="mt-4 flex w-full items-center justify-center rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-muted"
        >
          Continue with Google
        </button>

        <div className="mt-6 rounded-lg border border-dashed border-border bg-muted/40 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Demo accounts
            </span>
            <span className="text-[10px] text-muted-foreground">click to sign in</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={busy}
                onClick={() => void demoSignIn(a)}
                className="rounded-md border border-border bg-background px-2 py-1.5 text-left text-xs hover:bg-muted disabled:opacity-60"
              >
                <div className="font-medium">{a.label}</div>
                <div className="truncate text-[10px] text-muted-foreground">{a.email}</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">
            Passwords match the role (e.g.{" "}
            <code className="rounded bg-background px-1">admin123</code>). The first click
            provisions the shared demo workspace automatically.
          </p>
        </div>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {mode === "login" ? "New here?" : "Have an account?"}{" "}
          <button
            onClick={() => setMode(mode === "login" ? "register" : "login")}
            className="text-primary hover:underline"
          >
            {mode === "login" ? "Create account" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}
