import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { BuildingsPanel } from "./admin.buildings";
import { FeaturesPanel } from "./admin.features";
import RoomsPanel from "@/components/admin/RoomsPanel";
import ImportPanel from "@/components/admin/ImportPanel";

const search = z.object({
  tab: z.enum(["buildings", "offices", "features", "import"]).default("buildings"),
});

export const Route = createFileRoute("/admin/data")({ staticData: { sitemap: false },
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Campus data · Admin · GeoGrid" },
      {
        name: "description",
        content:
          "Buildings, offices, features and spreadsheet uploads for every campus, in one place.",
      },
      { property: "og:title", content: "Campus data · GeoGrid Campus" },
      {
        property: "og:description",
        content: "Manage buildings, offices, map features and bulk uploads for each campus.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DataPage,
});

const TABS = [
  { id: "buildings", label: "Buildings" },
  { id: "offices", label: "Offices" },
  { id: "features", label: "Features" },
  { id: "import", label: "Bulk upload" },
] as const;

function DataPage() {
  const { tab } = Route.useSearch();
  const nav = useNavigate({ from: "/admin/data" });

  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">Campus data</h2>
        <p className="text-sm text-muted-foreground">
          Buildings, the offices inside them, map features and spreadsheet uploads — each tied to a
          campus. Grid cells are filled in automatically from the coordinates.
        </p>
      </div>

      <div className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => nav({ search: { tab: t.id } })}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              tab === t.id
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "buildings" && <BuildingsPanel />}
      {tab === "offices" && <RoomsPanel />}
      {tab === "features" && <FeaturesPanel />}
      {tab === "import" && <ImportPanel />}
    </section>
  );
}
