import { createFileRoute, Link } from "@tanstack/react-router";
import { usePublishedCampus } from "@/lib/published-campus";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Building2, Grid3x3, Layers, MapPin, Navigation, Users } from "lucide-react";

export const Route = createFileRoute("/offices/$officeId")({ staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Office details — GeoGrid Campus" },
      { name: "description", content: "Where this campus office is, which building and floor, and how to get there." },
      { property: "og:title", content: "Office details — GeoGrid Campus" },
      { property: "og:description", content: "Where this campus office is, which building and floor, and how to get there." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OfficePage,
});

function OfficePage() {
  const { officeId } = Route.useParams();
  const { rooms, buildings, campus } = usePublishedCampus();
  const room = rooms.find((r) => r.id === officeId);

  if (!room) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-primary">
          <ArrowLeft className="h-4 w-4" /> Back to map
        </Link>
        <p className="mt-6 text-sm text-muted-foreground">
          {rooms.length ? "This office could not be found." : "Loading office…"}
        </p>
      </div>
    );
  }

  const building = buildings.find((b) => b.id === room.buildingId);
  const lat = room.lat ?? building?.lat;
  const lng = room.lng ?? building?.lng;
  const neighbours = rooms
    .filter((r) => r.id !== room.id && r.buildingId && r.buildingId === room.buildingId)
    .sort((a, b) => (a.floor ?? "").localeCompare(b.floor ?? "") || a.name.localeCompare(b.name));

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-2xl space-y-5 p-5">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to map
        </Link>

        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {campus?.name ?? "Campus"} · Office
          </div>
          <h1 className="mt-1 text-2xl font-semibold">{room.name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            {room.department && <Badge variant="secondary">{room.department}</Badge>}
            {room.faculty && <Badge variant="outline">{room.faculty}</Badge>}
          </div>
        </div>

        <Card className="grid gap-4 p-4 sm:grid-cols-2">
          <Info icon={<Building2 className="h-4 w-4" />} label="Building" value={room.buildingName ?? building?.name ?? "Not linked yet"} />
          <Info icon={<Layers className="h-4 w-4" />} label="Floor" value={room.floor ?? "—"} />
          <Info icon={<Grid3x3 className="h-4 w-4" />} label="Grid cell" value={room.geocode ?? "—"} />
          <Info
            icon={<MapPin className="h-4 w-4" />}
            label="Coordinates"
            value={lat != null && lng != null ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : "Not mapped yet"}
          />
        </Card>

        {lat != null && lng != null ? (
          <Button asChild className="w-full">
            <Link to="/" search={{ office: room.id }}>
              <Navigation className="h-4 w-4" /> Get directions
            </Link>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Directions will be available once this office's building is mapped.</p>
        )}

        {neighbours.length > 0 && (
          <div className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Users className="h-4 w-4" /> Other offices in this building ({neighbours.length})
            </h2>
            <div className="space-y-1.5">
              {neighbours.map((n) => (
                <Link
                  key={n.id}
                  to="/offices/$officeId"
                  params={{ officeId: n.id }}
                  className="flex items-center justify-between rounded-md border border-border/60 bg-card/70 px-3 py-2 text-sm hover:border-primary/50"
                >
                  <span className="truncate">{n.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{n.floor ?? ""}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <div className="mt-0.5 text-primary">{icon}</div>
      <div>
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="text-sm">{value}</div>
      </div>
    </div>
  );
}
