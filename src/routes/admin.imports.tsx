import { createFileRoute, redirect } from "@tanstack/react-router";

// Bulk import now lives with buildings, offices and features on one screen.
export const Route = createFileRoute("/admin/imports")({ staticData: { sitemap: false },
  beforeLoad: () => {
    throw redirect({ to: "/admin/data", search: { tab: "import" } as never });
  },
  component: () => null,
});
