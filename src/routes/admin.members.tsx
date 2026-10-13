import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export const Route = createFileRoute("/admin/members")({ staticData: { sitemap: false }, component: Members });

type OrgRole = "VIEWER" | "EDITOR" | "ADMIN" | "OWNER";
interface Member {
  userId: string;
  role: OrgRole;
  createdAt: string;
  user: { id: string; email: string; displayName?: string | null; avatarUrl?: string | null };
}

const ROLES: OrgRole[] = ["VIEWER", "EDITOR", "ADMIN", "OWNER"];

function Members() {
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("VIEWER");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<Member[]>("/orgs/current/members")
      .then(setMembers)
      .catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await api<{ added: boolean; email: string; invite?: { token: string } }>(
        "/orgs/current/invites",
        {
          method: "POST",
          body: JSON.stringify({ email, role }),
        },
      );
      setMsg(
        r.added
          ? `${r.email} added to workspace.`
          : `Invite link: ${window.location.origin}/auth/login?invite=${r.invite?.token}`,
      );
      setEmail("");
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function setMemberRole(userId: string, newRole: OrgRole) {
    await api(`/orgs/current/members/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ role: newRole }),
    });
    await load();
  }

  async function remove(userId: string) {
    if (!confirm("Remove this member?")) return;
    await api(`/orgs/current/members/${userId}`, { method: "DELETE" });
    await load();
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Members</h2>
        <p className="text-sm text-muted-foreground">Invite teammates and manage their roles.</p>
      </div>

      <form onSubmit={invite} className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm flex-1 min-w-[220px]">
            <span className="mb-1 text-muted-foreground">Email</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              required
              placeholder="teammate@example.com"
              className="rounded-md border border-border bg-background px-2 py-1.5"
            />
          </label>
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-muted-foreground">Role</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as OrgRole)}
              className="rounded-md border border-border bg-background px-2 py-1.5"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy}
            className="rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {busy ? "Sending…" : "Invite"}
          </button>
        </div>
        {msg && <p className="text-sm text-primary break-all">{msg}</p>}
        {err && <p className="text-sm text-destructive">{err}</p>}
      </form>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">User</th>
              <th className="px-3 py-2 text-left">Email</th>
              <th className="px-3 py-2 text-left">Role</th>
              <th className="px-3 py-2 text-left">Joined</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.userId} className="border-t border-border">
                <td className="px-3 py-2">{m.user.displayName ?? "—"}</td>
                <td className="px-3 py-2 text-muted-foreground">{m.user.email}</td>
                <td className="px-3 py-2">
                  <select
                    value={m.role}
                    onChange={(e) => setMemberRole(m.userId, e.target.value as OrgRole)}
                    className="rounded-md border border-border bg-background px-2 py-1"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {new Date(m.createdAt).toLocaleDateString()}
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    onClick={() => remove(m.userId)}
                    className="text-xs text-destructive hover:underline"
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            {members.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  No members yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
