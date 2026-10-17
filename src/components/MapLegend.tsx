import React, { useState } from "react";
import { X, Layers, ChevronDown, ChevronUp, MapPin, Grid3x3, Navigation, Sun, Droplets, Shield, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

interface MapLegendProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  theme: "light" | "dark";
  className?: string;
}

export default function MapLegend({
  open: controlledOpen,
  onOpenChange,
  theme,
  className = "",
}: MapLegendProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const toggle = () => {
    if (onOpenChange) {
      onOpenChange(!isOpen);
    } else {
      setInternalOpen(!isOpen);
    }
  };

  const isDark = theme === "dark";

  return (
    <div className={`pointer-events-auto ${className}`}>
      {/* Minimized Pill Toggle */}
      {!isOpen && (
        <button
          type="button"
          onClick={toggle}
          className="flex items-center gap-2 rounded-xl border border-border/70 bg-card/90 px-3 py-2 text-xs font-medium text-foreground shadow-xl backdrop-blur-xl transition hover:bg-card hover:scale-[1.02] active:scale-95"
          title="Open Map Legend"
          aria-label="Open Map Legend"
        >
          <Layers className="h-4 w-4 text-primary" />
          <span className="font-medium">Legend</span>
        </button>
      )}

      {/* Expanded Legend Card */}
      {isOpen && (
        <div className="w-[300px] sm:w-[320px] max-h-[80vh] flex flex-col rounded-2xl border border-border/80 bg-card/95 shadow-2xl backdrop-blur-2xl transition-all overflow-hidden animate-in fade-in zoom-in-95 duration-200">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border/60 px-3.5 py-2.5 bg-secondary/30">
            <div className="flex items-center gap-2">
              <div className="grid h-6 w-6 place-items-center rounded-lg bg-primary/15 text-primary">
                <Layers className="h-3.5 w-3.5" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-foreground tracking-tight">Map Legend</h3>
                <p className="text-[10px] text-muted-foreground">Campus symbols & survey keys</p>
              </div>
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={toggle}
              title="Close Legend"
              aria-label="Close Legend"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Scrollable Legend Items */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3.5 text-xs">
            {/* Section: Places & Buildings */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Buildings & Facilities
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex items-center gap-2 rounded-lg bg-secondary/25 p-1.5 border border-border/40">
                  <div
                    className="h-3.5 w-3.5 rounded-full shrink-0"
                    style={{ background: isDark ? "linear-gradient(135deg, #166534, #4ade80)" : "linear-gradient(135deg, #004741, #0d6d63)" }}
                  />
                  <span className="truncate text-foreground font-medium">Faculty / Academics</span>
                </div>

                <div className="flex items-center gap-2 rounded-lg bg-secondary/25 p-1.5 border border-border/40">
                  <div
                    className="h-3.5 w-3.5 rounded-full shrink-0"
                    style={{ background: isDark ? "linear-gradient(135deg, #0284c7, #38bdf8)" : "linear-gradient(135deg, #0f3a40, #164e63)" }}
                  />
                  <span className="truncate text-foreground font-medium">Senate / Admin</span>
                </div>

                <div className="flex items-center gap-2 rounded-lg bg-secondary/25 p-1.5 border border-border/40">
                  <div
                    className="h-3.5 w-3.5 rounded-full shrink-0"
                    style={{ background: isDark ? "linear-gradient(135deg, #6366f1, #818cf8)" : "linear-gradient(135deg, #312e81, #4338ca)" }}
                  />
                  <span className="truncate text-foreground font-medium">Library</span>
                </div>

                <div className="flex items-center gap-2 rounded-lg bg-secondary/25 p-1.5 border border-border/40">
                  <div
                    className="h-3.5 w-3.5 rounded-full shrink-0"
                    style={{ background: isDark ? "linear-gradient(135deg, #f59e0b, #fbbf24)" : "linear-gradient(135deg, #b45309, #d97706)" }}
                  />
                  <span className="truncate text-foreground font-medium">Hostel / Halls</span>
                </div>

                <div className="flex items-center gap-2 rounded-lg bg-secondary/25 p-1.5 border border-border/40">
                  <div
                    className="h-3.5 w-3.5 rounded-full shrink-0"
                    style={{ background: isDark ? "linear-gradient(135deg, #10b981, #34d399)" : "linear-gradient(135deg, #047857, #059669)" }}
                  />
                  <span className="truncate text-foreground font-medium">Sports / Rec</span>
                </div>

                <div className="flex items-center gap-2 rounded-lg bg-secondary/25 p-1.5 border border-border/40">
                  <div
                    className="h-3.5 w-3.5 rounded-full shrink-0"
                    style={{ background: isDark ? "linear-gradient(135deg, #64748b, #94a3b8)" : "linear-gradient(135deg, #334155, #475569)" }}
                  />
                  <span className="truncate text-foreground font-medium">Campus Gate</span>
                </div>
              </div>
            </div>

            {/* Section: Geodetic Survey & Control Points */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Survey & Control Points
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center gap-2.5 rounded-lg bg-secondary/25 px-2 py-1.5 border border-border/40">
                  {/* Gold Geodetic Triangle */}
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="shrink-0">
                    <polygon points="12,2 22,21 2,21" fill={isDark ? "#fbbf24" : "#d97706"} stroke="#ffffff" strokeWidth="2" strokeLinejoin="round" />
                    <circle cx="12" cy="14.5" r="3" fill="#ffffff" stroke={isDark ? "#fbbf24" : "#d97706"} strokeWidth="1" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">2nd-Order Control Point</span>
                    <p className="text-[10px] text-muted-foreground">Geodetic network anchor station</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg bg-secondary/25 px-2 py-1.5 border border-border/40">
                  {/* Olive Geodetic Triangle */}
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="shrink-0">
                    <polygon points="12,2 22,21 2,21" fill={isDark ? "#34d399" : "#059669"} stroke="#ffffff" strokeWidth="2" strokeLinejoin="round" />
                    <circle cx="12" cy="14.5" r="3" fill="#ffffff" stroke={isDark ? "#34d399" : "#059669"} strokeWidth="1" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">Survey Control Station</span>
                    <p className="text-[10px] text-muted-foreground">Standard survey traverse point</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Section: Infrastructure & Assets */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Infrastructure & Utilities
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center gap-2.5 rounded-lg bg-secondary/25 px-2 py-1.5 border border-border/40">
                  {/* Solar Pole Beacon */}
                  <div className="grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-white shrink-0 shadow-sm">
                    <Sun className="h-3 w-3" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">Solar Pole (SP-) & Street Lights</span>
                    <p className="text-[10px] text-muted-foreground">Photovoltaic lighting poles</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg bg-secondary/25 px-2 py-1.5 border border-border/40">
                  {/* Water Droplet */}
                  <div className="grid h-5 w-5 place-items-center rounded-full bg-sky-500 text-white shrink-0 shadow-sm">
                    <Droplets className="h-3 w-3" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">Water Utilities & Boreholes</span>
                    <p className="text-[10px] text-muted-foreground">Campus water supply points</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Section: Navigation & Position */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Navigation & Positioning
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center gap-2.5 rounded-lg bg-secondary/25 px-2 py-1.5 border border-border/40">
                  {/* GPS Puck */}
                  <div className="relative grid h-5 w-5 place-items-center rounded-full bg-primary/20 shrink-0">
                    <div className="h-3 w-3 rounded-full bg-white shadow-sm flex items-center justify-center">
                      <div className="h-2 w-2 rounded-full bg-primary" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">Your Location (GPS)</span>
                    <p className="text-[10px] text-muted-foreground">Live real-time position puck</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg bg-secondary/25 px-2 py-1.5 border border-border/40">
                  {/* Dropped Pin */}
                  <div className="grid h-5 w-5 place-items-center rounded-full bg-orange-600 text-white shrink-0 shadow-sm">
                    <MapPin className="h-3 w-3" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">Dropped / Tapped Pin</span>
                    <p className="text-[10px] text-muted-foreground">Custom destination or grid coordinate</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg bg-secondary/25 px-2 py-1.5 border border-border/40">
                  {/* Grid cell */}
                  <div className="grid h-5 w-5 place-items-center rounded border border-primary/50 text-primary shrink-0 bg-primary/10">
                    <Grid3x3 className="h-3 w-3" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">5m Geocode Cells</span>
                    <p className="text-[10px] text-muted-foreground">Deterministic grid (e.g. UNIUYO-MC-04-05)</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
