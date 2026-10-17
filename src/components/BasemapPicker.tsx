import { useEffect, useRef, useState } from "react";
import { Layers, Check } from "lucide-react";
import { BASEMAPS, type BasemapId } from "@/lib/basemaps";

interface Props {
  value: BasemapId;
  onChange: (id: BasemapId) => void;
  /** Floating overlay button (for use inside a relatively positioned map wrapper). */
  floating?: boolean;
  className?: string;
  buttonClassName?: string;
  iconOnly?: boolean;
}

/** Shared map layer switcher used by every map surface (public + admin). */
export default function BasemapPicker({
  value,
  onChange,
  floating = false,
  className = "",
  buttonClassName,
  iconOnly = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const active = BASEMAPS.find((b) => b.id === value) ?? BASEMAPS[0];

  return (
    <div
      ref={ref}
      className={`${floating ? "absolute right-3 top-3 z-[600]" : "relative"} ${className}`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className={
          buttonClassName ??
          "inline-flex items-center gap-1.5 rounded-md border border-border/60 bg-card/90 px-2.5 py-1.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-xl transition hover:bg-card"
        }
        title="Map layers"
        aria-label="Map layers"
        aria-expanded={open}
      >
        <Layers className="h-4 w-4" />
        {!iconOnly && <span className="hidden sm:inline">{active.label}</span>}
      </button>

      {open && (
        <div className="absolute right-0 z-[700] mt-1.5 w-40 overflow-hidden rounded-lg border border-border/60 bg-popover/95 p-1 shadow-xl backdrop-blur-xl">
          {BASEMAPS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange(b.id);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition hover:bg-muted ${
                b.id === value ? "font-semibold text-foreground" : "text-muted-foreground"
              }`}
            >
              {b.label}
              {b.id === value && <Check className="h-3.5 w-3.5" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
