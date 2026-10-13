import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { auth } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { ensureWorkspace } from "@/lib/workspace.functions";

export const Route = createFileRoute("/auth/callback")({ staticData: { sitemap: false },
  component: Callback,
});

function Callback() {
  const nav = useNavigate();
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        nav({ to: "/auth/login" });
        return;
      }
      try {
        auth.clear();
        const res = await ensureWorkspace();
        if (res?.orgId) auth.setOrg(res.orgId);
      } catch {
        /* fall through to admin; it re-resolves the workspace */
      }
      nav({ to: "/admin" });
    })();
  }, [nav]);
  return (
    <div className="min-h-screen flex items-center justify-center text-muted-foreground">
      Signing you in…
    </div>
  );
}
