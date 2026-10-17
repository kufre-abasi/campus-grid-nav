import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { BuildingsPanel } from "./admin.buildings";
import { FeaturesPanel } from "./admin.features";
import RoomsPanel from "@/components/admin/RoomsPanel";
import ImportPanel from "@/components/admin/ImportPanel";
import { Building2, Database, DoorOpen, MapPin, UploadCloud } from "lucide-react";

const search = z.object({
  tab: z.enum(["buildings", "offices", "features", "import"]).default("buildings"),
});

export const Route = createFileRoute("/admin/data")({
  staticData: { sitemap: false },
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
  { id: "buildings", label: "Buildings", icon: Building2 },
  { id: "offices", label: "Offices & Rooms", icon: DoorOpen },
  { id: "features", label: "Map Features", icon: MapPin },
  { id: "import", label: "Bulk Upload", icon: UploadCloud },
] as const;

function DataPage() {
  const { tab } = Route.useSearch();
  const nav = useNavigate({ from: "/admin/data" });

  return (
    <section className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <span>Campus Data & Geocoded Assets</span>
            <span className="rounded-full bg-primary/15 text-primary px-2.5 py-0.5 text-xs font-semibold">
              Live Assets
            </span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage buildings, internal rooms, infrastructure points, and bulk spreadsheet ingestion
          </p>
        </div>
      </div>

      {/* Segmented Sub-tab Navigation */}
      <div className="flex items-center gap-1 rounded-xl border border-border/60 bg-card p-1 shadow-2xs max-w-fit overflow-x-auto">
        {TABS.map((t) => {
          const Icon = t.icon;
          const isActive = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => nav({ search: { tab: t.id } })}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      <div className="rounded-xl border border-border/50 bg-card p-4 sm:p-6 shadow-2xs">
        {tab === "buildings" && <BuildingsPanel />}
        {tab === "offices" && <RoomsPanel />}
        {tab === "features" && <FeaturesPanel />}
        {tab === "import" && <ImportPanel />}
      </div>
    </section>
  );
}
