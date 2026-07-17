import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { auth } from "@/lib/api";

export const Route = createFileRoute("/auth/callback")({
  component: Callback,
});

function Callback() {
  const nav = useNavigate();
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const accessToken = p.get("accessToken");
    const refreshToken = p.get("refreshToken") ?? undefined;
    const orgId = p.get("orgId") ?? undefined;
    if (accessToken) {
      auth.setSession({ accessToken, refreshToken, orgId });
      nav({ to: "/admin" });
    } else {
      nav({ to: "/auth/login" });
    }
  }, [nav]);
  return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Signing you in…</div>;
}
