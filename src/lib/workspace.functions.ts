import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Demo accounts available on the sign-in page. Mirrors backend/prisma/seed.ts. */
export const DEMO_ACCOUNTS = [
  { role: "OWNER", email: "owner@geogrid.local", password: "owner123", label: "Owner" },
  { role: "ADMIN", email: "admin@geogrid.local", password: "admin123", label: "Admin" },
  { role: "EDITOR", email: "editor@geogrid.local", password: "editor123", label: "Editor" },
  { role: "VIEWER", email: "viewer@geogrid.local", password: "viewer123", label: "Viewer" },
] as const;

function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 40) || "workspace"
  );
}

/**
 * Ensures the signed-in user has a profile and at least one workspace.
 * Safe to call on every sign-in.
 */
export const ensureWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = authUser?.user?.email ?? "";
    const displayName =
      (authUser?.user?.user_metadata?.display_name as string | undefined) ??
      (authUser?.user?.user_metadata?.full_name as string | undefined) ??
      email.split("@")[0];

    await supabaseAdmin
      .from("profiles")
      .upsert({ id: userId, email, displayName }, { onConflict: "id" });

    // Auto-accept any pending invites for this email.
    const { data: invites } = await supabaseAdmin
      .from("org_invites")
      .select("*")
      .eq("email", email.toLowerCase())
      .is("acceptedAt", null);

    for (const inv of invites ?? []) {
      await supabaseAdmin
        .from("memberships")
        .upsert({ orgId: inv.orgId, userId, role: inv.role }, { onConflict: "orgId,userId" });
      await supabaseAdmin
        .from("org_invites")
        .update({ acceptedAt: new Date().toISOString() })
        .eq("id", inv.id);
    }

    const { data: memberships } = await supabaseAdmin
      .from("memberships")
      .select("orgId")
      .eq("userId", userId);

    if (!memberships || memberships.length === 0) {
      const name = `${displayName || "My"} Workspace`;
      const { data: org, error } = await supabaseAdmin
        .from("organizations")
        .insert({ name, slug: `${slugify(name)}-${userId.slice(0, 6)}` })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      await supabaseAdmin.from("memberships").insert({ orgId: org.id, userId, role: "OWNER" });
      await supabaseAdmin.from("campuses").insert({
        orgId: org.id,
        name: "University of Uyo — Main Campus",
        code: "UNIUYO-MC",
        centerLat: 5.040782,
        centerLng: 7.976847,
      });
      return { orgId: org.id, created: true };
    }

    return { orgId: memberships[0].orgId, created: false };
  });

/** Invite a teammate by email: adds them directly if they already have an account. */
export const inviteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orgId: z.string().uuid(),
        email: z.string().email(),
        role: z.enum(["VIEWER", "EDITOR", "ADMIN", "OWNER"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: membership } = await context.supabase
      .from("memberships")
      .select("role")
      .eq("orgId", data.orgId)
      .eq("userId", context.userId)
      .maybeSingle();
    const allowed = membership?.role === "ADMIN" || membership?.role === "OWNER";
    if (!allowed) throw new Error("Forbidden: admin role required");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = data.email.toLowerCase();

    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (existing) {
      const { error } = await supabaseAdmin
        .from("memberships")
        .upsert(
          { orgId: data.orgId, userId: existing.id, role: data.role },
          { onConflict: "orgId,userId" },
        );
      if (error) throw new Error(error.message);
      await supabaseAdmin.from("audit_logs").insert({
        orgId: data.orgId,
        userId: context.userId,
        action: "member.add",
        entity: "membership",
        entityId: existing.id,
        diff: { email, role: data.role },
      });
      return { added: true, email };
    }

    const { data: invite, error } = await supabaseAdmin
      .from("org_invites")
      .insert({ orgId: data.orgId, email, role: data.role })
      .select("token")
      .single();
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("audit_logs").insert({
      orgId: data.orgId,
      userId: context.userId,
      action: "member.invite",
      entity: "org_invite",
      diff: { email, role: data.role },
    });
    return { added: false, email, invite: { token: invite.token } };
  });

/**
 * Creates the four fixed demo accounts and a shared demo workspace.
 * Idempotent and limited to the hardcoded demo credentials above.
 */
export const seedDemoAccounts = createServerFn({ method: "POST" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  let orgId: string;
  const { data: existingOrg } = await supabaseAdmin
    .from("organizations")
    .select("id")
    .eq("slug", "geogrid-demo")
    .maybeSingle();

  if (existingOrg) {
    orgId = existingOrg.id;
  } else {
    const { data: org, error } = await supabaseAdmin
      .from("organizations")
      .insert({ name: "GeoGrid Demo", slug: "geogrid-demo" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    orgId = org.id;
  }

  for (const acct of DEMO_ACCOUNTS) {
    let userId: string | null = null;
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", acct.email)
      .maybeSingle();

    if (profile) {
      userId = profile.id;
    } else {
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
        email: acct.email,
        password: acct.password,
        email_confirm: true,
        user_metadata: { display_name: acct.label },
      });
      if (error && !/already/i.test(error.message)) throw new Error(error.message);
      userId = created?.user?.id ?? null;
      if (!userId) {
        const { data: list } = await supabaseAdmin.auth.admin.listUsers();
        userId = list?.users.find((u) => u.email === acct.email)?.id ?? null;
      }
      if (userId) {
        await supabaseAdmin
          .from("profiles")
          .upsert({ id: userId, email: acct.email, displayName: acct.label }, { onConflict: "id" });
      }
    }

    if (userId) {
      await supabaseAdmin
        .from("memberships")
        .upsert({ orgId, userId, role: acct.role }, { onConflict: "orgId,userId" });
    }
  }

  const { data: campus } = await supabaseAdmin
    .from("campuses")
    .select("id")
    .eq("orgId", orgId)
    .maybeSingle();

  if (!campus) {
    const { data: newCampus } = await supabaseAdmin
      .from("campuses")
      .insert({
        orgId,
        name: "University of Uyo — Main Campus",
        code: "UNIUYO-MC",
        centerLat: 5.040782,
        centerLng: 7.976847,
      })
      .select("id")
      .single();

    if (newCampus) {
      const grids = [];
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 10; c++) {
          grids.push({
            orgId,
            campusId: newCampus.id,
            geocode: `UNIUYO-MC-${String.fromCharCode(65 + r)}${String(c + 1).padStart(2, "0")}`,
            row: r,
            col: c,
            centerLat: 5.040782 + (r - 4.5) * 0.000449,
            centerLng: 7.976847 + (c - 4.5) * 0.000451,
          });
        }
      }
      await supabaseAdmin.from("grids").insert(grids);
      await supabaseAdmin.from("buildings").insert([
        {
          orgId,
          campusId: newCampus.id,
          name: "Central Administrative Block",
          category: "administration",
          lat: 5.040782,
          lng: 7.976847,
        },
        {
          orgId,
          campusId: newCampus.id,
          name: "Main Library",
          category: "academic",
          lat: 5.04123,
          lng: 7.9773,
        },
        {
          orgId,
          campusId: newCampus.id,
          name: "Faculty of Engineering",
          category: "academic",
          lat: 5.0401,
          lng: 7.9764,
        },
        {
          orgId,
          campusId: newCampus.id,
          name: "Student Centre",
          category: "amenity",
          lat: 5.0415,
          lng: 7.976,
        },
      ]);
    }
  }

  return { ok: true, accounts: DEMO_ACCOUNTS.map((a) => a.email) };
});
