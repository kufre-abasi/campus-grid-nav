import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  Mail,
  MoreVertical,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

export const Route = createFileRoute("/admin/members")({
  staticData: { sitemap: false },
  component: Members,
});

type OrgRole = "VIEWER" | "EDITOR" | "ADMIN" | "OWNER";
interface Member {
  userId: string;
  role: OrgRole;
  createdAt: string;
  user: { id: string; email: string; displayName?: string | null; avatarUrl?: string | null };
}

const ROLES: { id: OrgRole; label: string; desc: string }[] = [
  { id: "VIEWER", label: "Viewer", desc: "Read-only access to maps & campus data" },
  { id: "EDITOR", label: "Editor", desc: "Can draw features, add buildings & edit grids" },
  { id: "ADMIN", label: "Admin", desc: "Can manage members, campuses, & audit logs" },
  { id: "OWNER", label: "Owner", desc: "Full administrative ownership of workspace" },
];

function getRoleBadge(role: OrgRole) {
  switch (role) {
    case "OWNER":
      return "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
    case "ADMIN":
      return "border-teal-500/30 bg-teal-500/15 text-teal-700 dark:text-teal-300";
    case "EDITOR":
      return "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300";
    case "VIEWER":
    default:
      return "border-border/60 bg-muted/60 text-muted-foreground";
  }
}

function getInitials(nameOrEmail?: string | null): string {
  if (!nameOrEmail) return "U";
  const parts = nameOrEmail.trim().split(/[\s@._-]+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return nameOrEmail.slice(0, 2).toUpperCase();
}

function Members() {
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("VIEWER");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [msg, setMsg] = useState<{ text: string; link?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    return api<Member[]>("/orgs/current/members")
      .then(setMembers)
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };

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
      if (r.added) {
        setMsg({ text: `${r.email} has been added directly to the workspace.` });
      } else if (r.invite?.token) {
        const link = `${window.location.origin}/auth/login?invite=${r.invite.token}`;
        setMsg({ text: `Invitation link generated for ${email}:`, link });
      }
      setEmail("");
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function setMemberRole(userId: string, newRole: OrgRole) {
    try {
      await api(`/orgs/current/members/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role: newRole }),
      });
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function remove(userId: string, name: string) {
    if (!confirm(`Remove ${name} from this organization workspace?`)) return;
    try {
      await api(`/orgs/current/members/${userId}`, { method: "DELETE" });
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      if (roleFilter !== "ALL" && m.role !== roleFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const name = (m.user.displayName ?? "").toLowerCase();
      const mail = m.user.email.toLowerCase();
      return name.includes(q) || mail.includes(q);
    });
  }, [members, search, roleFilter]);

  const copyInviteLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <section className="space-y-6">
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <span>Workspace Members</span>
            <span className="rounded-full bg-primary/15 text-primary px-2.5 py-0.5 text-xs font-semibold">
              {members.length} {members.length === 1 ? "member" : "members"}
            </span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage teammates, assign role permissions, and send invitations
          </p>
        </div>
      </div>

      {/* Invite Member Card */}
      <div className="rounded-xl border border-border/60 bg-card p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center gap-2 mb-3.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <UserPlus className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Invite a new teammate</h3>
            <p className="text-[11px] text-muted-foreground">
              They'll receive an invitation link to join this workspace
            </p>
          </div>
        </div>

        <form onSubmit={invite} className="space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1 min-w-[240px]">
              <label className="block text-xs font-medium text-foreground mb-1">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  required
                  placeholder="colleague@institution.edu"
                  className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-2 text-xs font-medium placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>

            <div className="sm:w-56">
              <label className="block text-xs font-medium text-foreground mb-1">
                Role & Permissions
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as OrgRole)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} — {r.desc.split(" ")[0]}…
                  </option>
                ))}
              </select>
            </div>

            <button
              disabled={busy || !email.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-all disabled:opacity-50"
            >
              {busy ? (
                <>
                  <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                  <span>Inviting…</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Send Invite</span>
                </>
              )}
            </button>
          </div>

          {/* Success Invite Message Card */}
          {msg && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300 space-y-2">
              <div className="flex items-center gap-2 font-medium">
                <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{msg.text}</span>
              </div>
              {msg.link && (
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={msg.link}
                    className="flex-1 rounded border border-emerald-500/30 bg-background/80 px-2 py-1 text-[11px] font-mono select-all text-foreground"
                  />
                  <button
                    type="button"
                    onClick={() => copyInviteLink(msg.link!)}
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-xs font-medium transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {err && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{err}</span>
            </div>
          )}
        </form>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email…"
            className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-1.5 text-xs placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring shadow-2xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Filter role:</span>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring shadow-2xs"
          >
            <option value="ALL">All Roles ({members.length})</option>
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} ({members.filter((m) => m.role === r.id).length})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Members Table */}
      <div className="overflow-hidden rounded-xl border border-border/50 bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/40">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">User</th>
                <th className="px-4 py-3 text-left font-semibold">Email</th>
                <th className="px-4 py-3 text-left font-semibold">Role</th>
                <th className="px-4 py-3 text-left font-semibold">Joined Date</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filteredMembers.map((m) => {
                const displayName = m.user.displayName ?? m.user.email.split("@")[0];
                return (
                  <tr key={m.userId} className="hover:bg-muted/20 transition-colors">
                    {/* User Profile */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <Avatar className="h-7 w-7 text-[10px]">
                          {m.user.avatarUrl && <AvatarImage src={m.user.avatarUrl} alt={displayName} />}
                          <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                            {getInitials(displayName)}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-semibold text-foreground text-xs">{displayName}</p>
                          {m.user.displayName && (
                            <p className="text-[10px] text-muted-foreground">{m.user.email}</p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Email */}
                    <td className="px-4 py-3 font-mono text-muted-foreground">
                      {m.user.email}
                    </td>

                    {/* Role Picker */}
                    <td className="px-4 py-3">
                      <select
                        value={m.role}
                        onChange={(e) => setMemberRole(m.userId, e.target.value as OrgRole)}
                        className={cn(
                          "rounded-md border px-2 py-1 text-[11px] font-semibold uppercase tracking-wider focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer",
                          getRoleBadge(m.role),
                        )}
                      >
                        {ROLES.map((r) => (
                          <option key={r.id} value={r.id} className="bg-card text-foreground">
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Joined Date */}
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="h-3 w-3 opacity-60" />
                        <span>{new Date(m.createdAt).toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}</span>
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => remove(m.userId, displayName)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        title="Remove member"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Remove</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredMembers.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Users className="h-8 w-8 text-muted-foreground/40" />
                      <p className="font-semibold text-sm text-foreground">No members found</p>
                      <p className="text-xs max-w-sm">
                        {search || roleFilter !== "ALL"
                          ? "Try adjusting your search query or role filter."
                          : "Invite colleagues to start collaborating in this workspace."}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
