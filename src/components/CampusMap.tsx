import { useEffect, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Rectangle,
  Polygon,
  Marker,
  Popup,
  Tooltip,
  Polyline,
  CircleMarker,
  useMapEvents,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair } from "lucide-react";
import { BUILDINGS, CAMPUS_CENTER, GRIDS, type Building, type Grid } from "@/lib/campus-data";
import { getBasemap, type BasemapId } from "@/lib/basemaps";
import { validFeatureColor } from "@/lib/feature-colors";

interface CategoryStyle {
  type: string;
  gradient: [string, string];
  iconColor: string;
  badgeBg: string;
  beaconColor: string;
  svgPath: string;
}

function getCategoryConfig(category: string | undefined, theme: "light" | "dark"): CategoryStyle {
  const cat = (category || "").toLowerCase();
  const isDark = theme === "dark";

  if (cat.includes("lib")) {
    return {
      type: "library",
      gradient: isDark ? ["#6366f1", "#818cf8"] : ["#312e81", "#4338ca"],
      iconColor: isDark ? "#c7d2fe" : "#3730a3",
      badgeBg: isDark ? "#0f172a" : "#ffffff",
      beaconColor: isDark ? "rgba(129, 140, 248, 0.45)" : "rgba(55, 48, 163, 0.35)",
      svgPath: `<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/><path d="M6 6h10M6 10h10"/>`,
    };
  }

  if (cat.includes("senate") || cat.includes("admin") || cat.includes("council") || cat.includes("office")) {
    return {
      type: "admin",
      gradient: isDark ? ["#0284c7", "#38bdf8"] : ["#0f3a40", "#164e63"],
      iconColor: isDark ? "#7dd3fc" : "#0f3a40",
      badgeBg: isDark ? "#0f172a" : "#ffffff",
      beaconColor: isDark ? "rgba(56, 189, 248, 0.45)" : "rgba(15, 58, 64, 0.35)",
      svgPath: `<path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v4"/>`,
    };
  }

  if (cat.includes("hostel") || cat.includes("hall") || cat.includes("dorm") || cat.includes("residence") || cat.includes("lodge")) {
    return {
      type: "hostel",
      gradient: isDark ? ["#f59e0b", "#fbbf24"] : ["#b45309", "#d97706"],
      iconColor: isDark ? "#fde68a" : "#b45309",
      badgeBg: isDark ? "#0f172a" : "#ffffff",
      beaconColor: isDark ? "rgba(251, 191, 36, 0.45)" : "rgba(180, 83, 9, 0.35)",
      svgPath: `<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`,
    };
  }

  if (cat.includes("sport") || cat.includes("recreation") || cat.includes("gym") || cat.includes("field") || cat.includes("stadium")) {
    return {
      type: "recreation",
      gradient: isDark ? ["#10b981", "#34d399"] : ["#047857", "#059669"],
      iconColor: isDark ? "#a7f3d0" : "#047857",
      badgeBg: isDark ? "#0f172a" : "#ffffff",
      beaconColor: isDark ? "rgba(52, 211, 153, 0.45)" : "rgba(4, 120, 87, 0.35)",
      svgPath: `<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34M12 2a6 6 0 0 0-6 6c0 2.5 1.5 4.5 4 5.5v1h4v-1c2.5-1 4-3 4-5.5a6 6 0 0 0-6-6Z"/>`,
    };
  }

  if (cat.includes("gate") || cat.includes("entrance") || cat.includes("exit") || cat.includes("security")) {
    return {
      type: "gate",
      gradient: isDark ? ["#64748b", "#94a3b8"] : ["#334155", "#475569"],
      iconColor: isDark ? "#e2e8f0" : "#334155",
      badgeBg: isDark ? "#0f172a" : "#ffffff",
      beaconColor: isDark ? "rgba(148, 163, 184, 0.45)" : "rgba(51, 65, 85, 0.35)",
      svgPath: `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>`,
    };
  }

  if (cat.includes("cafeteria") || cat.includes("food") || cat.includes("canteen") || cat.includes("buka") || cat.includes("dining")) {
    return {
      type: "food",
      gradient: isDark ? ["#f97316", "#fb923c"] : ["#c2410c", "#ea580c"],
      iconColor: isDark ? "#fed7aa" : "#c2410c",
      badgeBg: isDark ? "#0f172a" : "#ffffff",
      beaconColor: isDark ? "rgba(251, 146, 60, 0.45)" : "rgba(194, 65, 12, 0.35)",
      svgPath: `<path d="M18 2v20M6 2v7a3 3 0 0 0 6 0V2M18 10a4 4 0 0 1-4-4V2"/>`,
    };
  }

  if (cat.includes("health") || cat.includes("clinic") || cat.includes("medical") || cat.includes("hospital")) {
    return {
      type: "health",
      gradient: isDark ? ["#f43f5e", "#fb7185"] : ["#be123c", "#e11d48"],
      iconColor: isDark ? "#fecdd3" : "#be123c",
      badgeBg: isDark ? "#0f172a" : "#ffffff",
      beaconColor: isDark ? "rgba(251, 113, 133, 0.45)" : "rgba(190, 18, 60, 0.35)",
      svgPath: `<path d="M12 4v16M4 12h16"/>`,
    };
  }

  // Default: Academic / Faculty / Department (Cyprus Teal in light #004741, Olive Green in dark #166534 / #4ade80)
  return {
    type: "faculty",
    gradient: isDark ? ["#166534", "#4ade80"] : ["#004741", "#0d6d63"],
    iconColor: isDark ? "#86efac" : "#004741",
    badgeBg: isDark ? "#0f172a" : "#ffffff",
    beaconColor: isDark ? "rgba(74, 222, 128, 0.45)" : "rgba(0, 71, 65, 0.35)",
    svgPath: `<path d="M4 6h16M4 10h16M4 18h16M6 10v8M10 10v8M14 10v8M18 10v8M3 21h18M12 3l9 3H3z"/>`,
  };
}

const buildingIconCache = new Map<string, L.DivIcon>();

function getBuildingIcon(category: string, isSelected: boolean, theme: "light" | "dark"): L.DivIcon {
  const key = `${category.toLowerCase()}_${isSelected ? 1 : 0}_${theme}`;
  let icon = buildingIconCache.get(key);
  if (icon) return icon;

  const cfg = getCategoryConfig(category, theme);
  const gradId = `bgrad-${cfg.type}-${theme}-${isSelected ? "sel" : "nor"}`;

  if (isSelected) {
    icon = L.divIcon({
      className: "building-marker-selected",
      html: `
        <div class="pin-bounce" style="width:42px;height:50px;position:relative;display:flex;align-items:center;justify-content:center;">
          <div style="position:absolute;width:44px;height:44px;left:-1px;top:26px;border-radius:50%;background:${cfg.beaconColor};animation:pin-beacon 1.8s infinite ease-out;pointer-events:none;"></div>
          <svg width="42" height="50" viewBox="0 0 42 50" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 6px 14px rgba(0,0,0,0.45));">
            <defs>
              <linearGradient id="${gradId}" x1="0" y1="0" x2="42" y2="50" gradientUnits="userSpaceOnUse">
                <stop stop-color="${cfg.gradient[0]}"/>
                <stop offset="1" stop-color="${cfg.gradient[1]}"/>
              </linearGradient>
            </defs>
            <ellipse cx="21" cy="48" rx="6.5" ry="2" fill="rgba(0,0,0,0.35)"/>
            <path d="M21 48 C21 48 38 31.5 38 18 C38 8.6 30.4 1 21 1 C11.6 1 4 8.6 4 18 C4 31.5 21 48 21 48 Z"
                  fill="url(#${gradId})"
                  stroke="#ffffff"
                  stroke-width="2.6"/>
            <circle cx="21" cy="18" r="11.5" fill="${cfg.badgeBg}" stroke="${cfg.iconColor}" stroke-width="1.2"/>
            <g transform="translate(11.4, 8.4) scale(0.8)" stroke="${cfg.iconColor}" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              ${cfg.svgPath}
            </g>
          </svg>
        </div>
      `,
      iconSize: [42, 50],
      iconAnchor: [21, 48],
      popupAnchor: [0, -46],
    });
  } else {
    icon = L.divIcon({
      className: "building-marker-normal",
      html: `
        <div style="width:32px;height:38px;position:relative;cursor:pointer;">
          <svg width="32" height="38" viewBox="0 0 32 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 3px 6px rgba(0,0,0,0.32));">
            <defs>
              <linearGradient id="${gradId}" x1="0" y1="0" x2="32" y2="38" gradientUnits="userSpaceOnUse">
                <stop stop-color="${cfg.gradient[0]}"/>
                <stop offset="1" stop-color="${cfg.gradient[1]}"/>
              </linearGradient>
            </defs>
            <ellipse cx="16" cy="36.5" rx="5" ry="1.5" fill="rgba(0,0,0,0.25)"/>
            <path d="M16 36.5 C16 36.5 28.5 24 28.5 13.5 C28.5 6.6 22.9 1 16 1 C9.1 1 3.5 6.6 3.5 13.5 C3.5 24 16 36.5 16 36.5 Z"
                  fill="url(#${gradId})"
                  stroke="${theme === "dark" ? "rgba(255,255,255,0.25)" : "#ffffff"}"
                  stroke-width="1.6"/>
            <circle cx="16" cy="13.5" r="8.5" fill="${cfg.badgeBg}"/>
            <g transform="translate(8.8, 6.3) scale(0.6)" stroke="${cfg.iconColor}" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              ${cfg.svgPath}
            </g>
          </svg>
        </div>
      `,
      iconSize: [32, 38],
      iconAnchor: [16, 36.5],
      popupAnchor: [0, -35],
    });
  }

  buildingIconCache.set(key, icon);
  return icon;
}

const userIconCache = new Map<string, L.DivIcon>();

function getUserIcon(theme: "light" | "dark"): L.DivIcon {
  let icon = userIconCache.get(theme);
  if (icon) return icon;

  const isDark = theme === "dark";
  const pulseColor = isDark ? "rgba(74, 222, 128, 0.4)" : "rgba(0, 71, 65, 0.35)";
  const coreStart = isDark ? "#4ade80" : "#0d9488";
  const coreEnd = isDark ? "#166534" : "#004741";
  const shadow = isDark
    ? "0 3px 14px rgba(74,222,128,0.5), 0 0 0 1.5px rgba(74,222,128,0.4)"
    : "0 3px 12px rgba(0,71,65,0.4), 0 0 0 1.5px rgba(0,71,65,0.2)";

  icon = L.divIcon({
    className: "user-location-puck",
    html: `
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:0;border-radius:50%;background:${pulseColor};animation:user-pulse 2.2s cubic-bezier(0.1, 0.8, 0.2, 1) infinite;pointer-events:none;"></div>
        <div style="position:relative;width:18px;height:18px;border-radius:50%;background:#ffffff;box-shadow:${shadow};display:flex;align-items:center;justify-content:center;">
          <div style="width:11px;height:11px;border-radius:50%;background:linear-gradient(135deg, ${coreStart}, ${coreEnd});display:flex;align-items:center;justify-content:center;">
            <div style="width:3px;height:3px;border-radius:50%;background:rgba(255,255,255,0.95);"></div>
          </div>
        </div>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });

  userIconCache.set(theme, icon);
  return icon;
}

const droppedPinCache = new Map<string, L.DivIcon>();

function getDroppedPinIcon(theme: "light" | "dark"): L.DivIcon {
  let icon = droppedPinCache.get(theme);
  if (icon) return icon;

  const isDark = theme === "dark";
  const gradStart = isDark ? "#fb923c" : "#ea580c";
  const gradEnd = isDark ? "#f43f5e" : "#dc2626";
  const iconStroke = isDark ? "#fb923c" : "#ea580c";
  const badgeBg = isDark ? "#0f172a" : "#ffffff";
  const beaconColor = isDark ? "rgba(251, 146, 60, 0.45)" : "rgba(234, 88, 12, 0.4)";

  icon = L.divIcon({
    className: "dropped-pin-marker",
    html: `
      <div class="pin-bounce" style="width:38px;height:48px;position:relative;cursor:pointer;">
        <div style="position:absolute;width:40px;height:40px;left:-1px;top:26px;border-radius:50%;background:${beaconColor};animation:pin-beacon 1.8s infinite ease-out;pointer-events:none;"></div>
        <svg width="38" height="48" viewBox="0 0 38 48" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 5px 12px rgba(0,0,0,0.4));">
          <defs>
            <linearGradient id="dropped-pin-grad-${theme}" x1="0" y1="0" x2="38" y2="48" gradientUnits="userSpaceOnUse">
              <stop stop-color="${gradStart}"/>
              <stop offset="1" stop-color="${gradEnd}"/>
            </linearGradient>
          </defs>
          <ellipse cx="19" cy="46" rx="6" ry="1.8" fill="rgba(0,0,0,0.3)"/>
          <path d="M19 46 C19 46 34.5 30 34.5 17 C34.5 8.2 27.5 1 19 1 C10.5 1 3.5 8.2 3.5 17 C3.5 30 19 46 19 46 Z"
                fill="url(#dropped-pin-grad-${theme})"
                stroke="#ffffff"
                stroke-width="2.2"/>
          <circle cx="19" cy="17" r="9.5" fill="${badgeBg}"/>
          <g transform="translate(10.6, 8.6) scale(0.7)" stroke="${iconStroke}" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="7"/>
            <line x1="12" y1="2" x2="12" y2="6"/>
            <line x1="12" y1="18" x2="12" y2="22"/>
            <line x1="2" y1="12" x2="6" y2="12"/>
            <line x1="18" y1="12" x2="22" y2="12"/>
          </g>
        </svg>
      </div>
    `,
    iconSize: [38, 48],
    iconAnchor: [19, 46],
    popupAnchor: [0, -44],
  });

  droppedPinCache.set(theme, icon);
  return icon;
}

const featurePointIconCache = new Map<string, L.DivIcon>();

function getFeaturePointIcon(f: DrawnFeature, theme: "light" | "dark"): L.DivIcon {
  const name = (f.name || "").toLowerCase();
  const cat = (f.category || "").toLowerCase();
  const isDark = theme === "dark";

  const isControl = cat === "control" || name.includes("control") || name.startsWith("cp-") || name.startsWith("ctrl-");
  const isSecondOrder = isControl && f.controlOrder === 2;

  const isSolar = name.startsWith("sp-") || name.includes("solar") || cat.includes("solar") || cat.includes("pole") || cat.includes("light") || name.includes("lamp");

  const isWater = name.includes("water") || name.includes("borehole") || name.includes("tank") || name.includes("hydrant") || cat.includes("water") || cat.includes("utility");

  const isSecurity = name.includes("gate") || name.includes("security") || name.includes("checkpoint") || cat.includes("security");

  const isVegetation = name.includes("tree") || name.includes("garden") || cat.includes("tree") || cat.includes("vegetation");

  const key = `${isSecondOrder ? "ctrl2" : isControl ? "ctrl1" : isSolar ? "solar" : isWater ? "water" : isSecurity ? "sec" : isVegetation ? "veg" : "gen"}_${isDark ? "d" : "l"}_${f.color ?? ""}`;

  let icon = featurePointIconCache.get(key);
  if (icon) return icon;

  if (isSecondOrder) {
    // 2nd-Order Geodetic Control Point: Golden survey triangle monument with center target
    const fill = isDark ? "#fbbf24" : "#d97706";
    const stroke = isDark ? "#ffffff" : "#78350f";
    icon = L.divIcon({
      className: "control-point-order2",
      html: `
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,0.45));">
            <polygon points="14,2 26,24 2,24" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
            <circle cx="14" cy="16.5" r="3.6" fill="#ffffff" stroke="${fill}" stroke-width="1.2"/>
            <circle cx="14" cy="16.5" r="1.4" fill="${fill}"/>
          </svg>
        </div>
      `,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -14],
    });
  } else if (isControl) {
    // Standard Geodetic Control Point: Olive green survey triangle monument with center target
    const fill = isDark ? "#34d399" : "#059669";
    const stroke = isDark ? "#ffffff" : "#064e3b";
    icon = L.divIcon({
      className: "control-point-generic",
      html: `
        <div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" style="filter:drop-shadow(0 2px 5px rgba(0,0,0,0.35));">
            <polygon points="12,2 22,21 2,21" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
            <circle cx="12" cy="14.5" r="3" fill="#ffffff" stroke="${fill}" stroke-width="1"/>
            <circle cx="12" cy="14.5" r="1.2" fill="${fill}"/>
          </svg>
        </div>
      `,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  } else if (isSolar) {
    // Solar Pole (SP-) & Street Light Marker with glowing amber head
    const solarBg = isDark ? "#fbbf24" : "#f59e0b";
    const border = isDark ? "#ffffff" : "#78350f";
    const sunColor = isDark ? "#1e293b" : "#ffffff";
    icon = L.divIcon({
      className: "solar-pole-marker",
      html: `
        <div style="width:26px;height:26px;position:relative;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <div style="position:absolute;width:24px;height:24px;border-radius:50%;background:${solarBg};opacity:0.25;animation:pin-beacon 2.4s infinite ease-out;pointer-events:none;"></div>
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none" style="filter:drop-shadow(0 2px 6px rgba(0,0,0,0.35));">
            <circle cx="13" cy="13" r="11" fill="${solarBg}" stroke="${border}" stroke-width="1.8"/>
            <g transform="translate(6.5, 6.5)" stroke="${sunColor}" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="6.5" cy="6.5" r="2.8"/>
              <line x1="6.5" y1="0.5" x2="6.5" y2="2"/>
              <line x1="6.5" y1="11" x2="6.5" y2="12.5"/>
              <line x1="0.5" y1="6.5" x2="2" y2="6.5"/>
              <line x1="11" y1="6.5" x2="12.5" y2="6.5"/>
              <line x1="2.2" y1="2.2" x2="3.3" y2="3.3"/>
              <line x1="9.7" y1="9.7" x2="10.8" y2="10.8"/>
              <line x1="2.2" y1="10.8" x2="3.3" y2="9.7"/>
              <line x1="9.7" y1="3.3" x2="10.8" y2="2.2"/>
            </g>
          </svg>
        </div>
      `,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      popupAnchor: [0, -13],
    });
  } else if (isWater) {
    // Water & Borehole Marker
    const waterBg = isDark ? "#38bdf8" : "#0284c7";
    icon = L.divIcon({
      className: "water-utility-marker",
      html: `
        <div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" style="filter:drop-shadow(0 2px 5px rgba(0,0,0,0.3));">
            <circle cx="12" cy="12" r="10" fill="${waterBg}" stroke="#ffffff" stroke-width="1.8"/>
            <path d="M12 5.5 C12 5.5 8 11 8 13.5 C8 15.7 9.8 17.5 12 17.5 C14.2 17.5 16 15.7 16 13.5 C16 11 12 5.5 12 5.5 Z" fill="#ffffff"/>
          </svg>
        </div>
      `,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  } else if (isSecurity) {
    // Security / Checkpoint Marker
    const secBg = isDark ? "#94a3b8" : "#334155";
    icon = L.divIcon({
      className: "security-gate-marker",
      html: `
        <div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" style="filter:drop-shadow(0 2px 5px rgba(0,0,0,0.3));">
            <circle cx="12" cy="12" r="10" fill="${secBg}" stroke="#ffffff" stroke-width="1.8"/>
            <path d="M12 6 L17 8 V12 C17 15 14.5 17.5 12 18.5 C9.5 17.5 7 15 7 12 V8 Z" fill="#ffffff"/>
          </svg>
        </div>
      `,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  } else if (isVegetation) {
    // Vegetation / Tree Marker
    const vegBg = isDark ? "#34d399" : "#059669";
    icon = L.divIcon({
      className: "vegetation-marker",
      html: `
        <div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" style="filter:drop-shadow(0 2px 5px rgba(0,0,0,0.3));">
            <circle cx="12" cy="12" r="10" fill="${vegBg}" stroke="#ffffff" stroke-width="1.8"/>
            <path d="M12 4 C9 8 7 12 7 15 C7 17.8 9.2 20 12 20 C14.8 20 17 17.8 17 15 C17 12 15 8 12 4 Z" fill="#ffffff"/>
          </svg>
        </div>
      `,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  } else {
    // Default Survey Feature Point
    const customColor = f.color && validFeatureColor(f.color) ? f.color : (isDark ? "#34d399" : "#059669");
    icon = L.divIcon({
      className: "custom-point-marker",
      html: `
        <div style="width:20px;height:20px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.3));">
            <circle cx="10" cy="10" r="8" fill="${customColor}" stroke="#ffffff" stroke-width="1.8"/>
            <circle cx="10" cy="10" r="2.8" fill="#ffffff"/>
          </svg>
        </div>
      `,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
      popupAnchor: [0, -10],
    });
  }

  featurePointIconCache.set(key, icon);
  return icon;
}

export type DrawMode = "none" | "point" | "line" | "polygon";

export interface DrawnFeature {
  id: string;
  type: "point" | "line" | "polygon";
  name: string;
  category: string;
  color?: string | null;
  controlOrder?: number;
  coords: [number, number][];
}

interface Props {
  showGrid: boolean;
  /** Basemap style; defaults to the theme-driven CARTO tiles. */
  basemap?: BasemapId;
  /** Published campus data; falls back to the bundled demo campus. */
  grids?: Grid[];
  buildings?: Building[];
  center?: [number, number];
  theme: "light" | "dark";
  selectedBuilding: Building | null;
  tappedPin?: { lat: number; lng: number; geocode?: string } | null;
  userLocation: [number, number] | null;
  route: [number, number][] | null;
  drawMode: DrawMode;
  drawnFeatures: DrawnFeature[];
  pendingDraw: [number, number][];
  pendingColor?: string;
  hideRecenter?: boolean;
  recenterClassName?: string;
  focusTarget?: [number, number] | null;
  focusTrigger?: number;
  onMapClick: (lat: number, lng: number) => void;
  onGridClick: (g: Grid) => void;
  onBuildingClick: (b: Building) => void;
}

function ClickHandler({ onMapClick }: { onMapClick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

/**
 * One-shot fly: only re-centers when the target identity changes.
 * After the initial fly, the user can pan/zoom freely without being snapped back.
 */
function FlyTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  const last = useRef<string>("");
  useEffect(() => {
    if (!target) return;
    const sig = `${target[0].toFixed(6)},${target[1].toFixed(6)}`;
    if (sig === last.current) return;
    last.current = sig;
    map.flyTo(target, 19, { duration: 0.8 });
    // On mobile, pan slightly so target marker sits in the visible top half above the 50vh bottom sheet
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setTimeout(() => {
        try {
          map.panBy([0, window.innerHeight * 0.16], { duration: 0.3 });
        } catch {}
      }, 600);
    }
  }, [target, map]);
  return null;
}

function FocusController({
  target,
  trigger,
}: {
  target: [number, number] | null;
  trigger?: number;
}) {
  const map = useMap();
  const last = useRef<number | undefined>(trigger);
  useEffect(() => {
    if (trigger !== undefined && trigger !== last.current && target) {
      last.current = trigger;
      map.flyTo(target, Math.max(map.getZoom(), 18), { duration: 0.7 });
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setTimeout(() => {
          try {
            map.panBy([0, window.innerHeight * 0.16], { duration: 0.3 });
          } catch {}
        }, 500);
      }
    }
  }, [trigger, target, map]);
  return null;
}

/**
 * One-shot fit: frames a route only when its endpoints change. User stays in
 * control of pan/zoom thereafter (Google-Maps-style flexible viewport).
 */
function FitRoute({ route }: { route: [number, number][] | null }) {
  const map = useMap();
  const last = useRef<string>("");
  useEffect(() => {
    if (!route || route.length < 2) return;
    const a = route[0],
      b = route[route.length - 1];
    const sig = `${a[0].toFixed(5)},${a[1].toFixed(5)}|${b[0].toFixed(5)},${b[1].toFixed(5)}|${route.length}`;
    if (sig === last.current) return;
    last.current = sig;
    const bounds = L.latLngBounds(route as [number, number][]);
    map.fitBounds(bounds, { padding: [60, 60], maxZoom: 19 });
  }, [route, map]);
  return null;
}

/** Floating recenter button — appears whenever there is a known anchor. */
function RecenterControl({
  anchor,
  className,
}: {
  anchor: [number, number] | null;
  className?: string;
}) {
  const map = useMap();
  if (!anchor) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        map.flyTo(anchor, Math.max(map.getZoom(), 18), { duration: 0.6 });
      }}
      className={
        className ??
        "absolute bottom-32 right-3.5 z-[600] grid h-11 w-11 place-items-center rounded-full border border-border/60 bg-card/90 text-foreground shadow-lg backdrop-blur-xl transition hover:bg-card active:scale-95 lg:bottom-6 lg:right-6"
      }
      title="Re-center"
      aria-label="Re-center map"
    >
      <Crosshair className="h-4 w-4" />
    </button>
  );
}

/**
 * Progressive grid overlay. Cells inside the current view are drawn onto a
 * shared canvas in small batches per animation frame, so the map stays
 * responsive. When the view holds too many cells for individual drawing, an
 * overview (outline + coarse block lines) is shown instead of nothing.
 */
function VisibleGrid({
  grids,
  color,
  onGridClick,
}: {
  grids: Grid[];
  color: string;
  onGridClick: (g: Grid) => void;
}) {
  const map = useMap();
  const clickRef = useRef(onGridClick);
  clickRef.current = onGridClick;
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!grids.length) return;
    const renderer = L.canvas({ padding: 0.3 });
    const layer = L.layerGroup().addTo(map);
    let frame = 0;
    let token = 0;

    // Overall extent, used for the overview.
    let S = Infinity, W = Infinity, N = -Infinity, E = -Infinity;
    for (const g of grids) {
      const [[s, w], [n, e]] = g.bounds;
      if (s < S) S = s;
      if (w < W) W = w;
      if (n > N) N = n;
      if (e > E) E = e;
    }
    const first = grids[0].bounds;
    const cellH = first[1][0] - first[0][0];
    const cellW = first[1][1] - first[0][1];

    const MAX_CELLS = 6000;
    const BATCH = 400;

    const draw = () => {
      const my = ++token;
      cancelAnimationFrame(frame);
      layer.clearLayers();
      const v = map.getBounds().pad(0.15);
      const visible: Grid[] = [];
      for (const g of grids) {
        const [[s, w], [n, e]] = g.bounds;
        if (n < v.getSouth() || s > v.getNorth() || e < v.getWest() || w > v.getEast()) continue;
        visible.push(g);
        if (visible.length > MAX_CELLS) break;
      }

      if (visible.length > MAX_CELLS) {
        // Overview: outline plus coarse lines so the grid is always visible.
        L.rectangle([[S, W], [N, E]], {
          renderer, color, weight: 1.5, fillOpacity: 0.03, opacity: 0.8, interactive: false,
        }).addTo(layer);
        const vs = Math.max(S, v.getSouth()), vn = Math.min(N, v.getNorth());
        const vw = Math.max(W, v.getWest()), ve = Math.min(E, v.getEast());
        const target = 40; // ~lines per axis on screen
        const stepR = Math.max(1, Math.ceil((vn - vs) / cellH / target));
        const stepC = Math.max(1, Math.ceil((ve - vw) / cellW / target));
        const dLat = cellH * stepR, dLng = cellW * stepC;
        for (let lat = S + Math.ceil((vs - S) / dLat) * dLat; lat <= vn; lat += dLat)
          L.polyline([[lat, vw], [lat, ve]], { renderer, color, weight: 0.5, opacity: 0.45, interactive: false }).addTo(layer);
        for (let lng = W + Math.ceil((vw - W) / dLng) * dLng; lng <= ve; lng += dLng)
          L.polyline([[vs, lng], [vn, lng]], { renderer, color, weight: 0.5, opacity: 0.45, interactive: false }).addTo(layer);
        setHint(`Overview — each line marks ${stepR}×${stepC} cells. Zoom in to see and tap single cells.`);
        return;
      }

      setHint(null);
      let i = 0;
      const step = () => {
        if (my !== token) return;
        const end = Math.min(i + BATCH, visible.length);
        for (; i < end; i++) {
          const g = visible[i];
          L.rectangle(g.bounds, { renderer, color, weight: 0.6, fillOpacity: 0.04, opacity: 0.55 })
            .on("click", (e) => {
              L.DomEvent.stopPropagation(e);
              clickRef.current(g);
            })
            .bindPopup(
              `<div class="text-sm"><div class="font-semibold">${g.geocode}</div><div class="text-xs opacity-70">${g.centerLat.toFixed(6)}, ${g.centerLng.toFixed(6)}</div></div>`,
            )
            .addTo(layer);
        }
        if (i < visible.length) frame = requestAnimationFrame(step);
      };
      step();
    };

    draw();
    map.on("moveend", draw);
    return () => {
      token++;
      cancelAnimationFrame(frame);
      map.off("moveend", draw);
      layer.remove();
    };
  }, [map, grids, color]);

  if (!hint) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 z-[600] -translate-x-1/2 rounded-full border border-border/60 bg-card/90 px-3 py-1 text-xs text-foreground shadow backdrop-blur">
      {hint}
    </div>
  );
}

export default function CampusMap(props: Props) {
  const {
    showGrid,
    theme,
    basemap = "default",
    grids = GRIDS,
    buildings = BUILDINGS,
    center = CAMPUS_CENTER,
    selectedBuilding,
    tappedPin,
    userLocation,
    route,
    drawMode,
    drawnFeatures,
    pendingDraw,
    pendingColor,
    onMapClick,
    onGridClick,
    onBuildingClick,
  } = props;

  const flyTarget = selectedBuilding
    ? ([selectedBuilding.lat, selectedBuilding.lng] as [number, number])
    : tappedPin
      ? ([tappedPin.lat, tappedPin.lng] as [number, number])
      : null;

  const base = getBasemap(basemap);
  const isImagery = base.id === "satellite" || base.id === "hybrid";

  const tileUrl =
    base.url ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

  const gridColor = isImagery
    ? "oklch(0.95 0.16 100)"
    : theme === "dark"
      ? "oklch(0.68 0.10 165)"
      : "oklch(0.32 0.06 175)";
  const routeColor = theme === "dark" ? "oklch(0.74 0.12 165)" : "oklch(0.32 0.06 175)";
  const routeHalo = theme === "dark" ? "oklch(0.64 0.11 165)" : "oklch(0.42 0.07 175)";

  return (
    <MapContainer center={center} zoom={18} className="h-full w-full" zoomControl={false}>
      <TileLayer
        key={base.id}
        attribution={base.attribution}
        url={tileUrl}
        subdomains={base.subdomains ?? "abcd"}
        maxZoom={base.maxZoom ?? 20}
      />
      {base.overlayUrl && (
        <TileLayer url={base.overlayUrl} subdomains="abcd" maxZoom={base.maxZoom ?? 20} />
      )}

      {showGrid && <VisibleGrid grids={grids} color={gridColor} onGridClick={onGridClick} />}

      {buildings.map((b) => {
        const isSelected = selectedBuilding?.id === b.id;
        return (
          <Marker
            key={b.id}
            position={[b.lat, b.lng]}
            icon={getBuildingIcon(b.category, isSelected, theme)}
            zIndexOffset={isSelected ? 1000 : 100}
            eventHandlers={{
              click: (e) => {
                L.DomEvent.stopPropagation(e);
                onBuildingClick(b);
              },
            }}
          >
            <Popup>
              <div className="text-sm font-sans">
                <div className="font-semibold text-foreground">{b.name}</div>
                <div className="text-xs text-muted-foreground">{b.category}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  Geocode: {grids.find((g) => g.id === b.gridId)?.geocode ?? "off-grid"}
                </div>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {tappedPin && (
        <Marker
          position={[tappedPin.lat, tappedPin.lng]}
          icon={getDroppedPinIcon(theme)}
          zIndexOffset={900}
          eventHandlers={{
            click: (e) => {
              L.DomEvent.stopPropagation(e);
            },
          }}
        >
          <Popup>
            <div className="text-sm font-sans">
              <div className="font-semibold text-primary">
                {tappedPin.geocode ? `Grid Pin · ${tappedPin.geocode}` : "Dropped Pin"}
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {tappedPin.lat.toFixed(6)}, {tappedPin.lng.toFixed(6)}
              </div>
            </div>
          </Popup>
        </Marker>
      )}

      {userLocation && (
        <Marker position={userLocation} icon={getUserIcon(theme)} zIndexOffset={850}>
          <Popup>
            <div className="text-xs font-semibold">You are here</div>
          </Popup>
        </Marker>
      )}

      {route && route.length > 1 && (
        <>
          <Polyline
            positions={route}
            pathOptions={{ color: routeHalo, weight: 12, opacity: 0.18 }}
          />
          <Polyline
            positions={route}
            pathOptions={{
              color: routeColor,
              weight: 5,
              opacity: 0.95,
              lineCap: "round",
              lineJoin: "round",
              dashArray: "1 12",
              className: "route-line",
            }}
          />
        </>
      )}

      {drawnFeatures.map((f) => {
        if (!f.coords || f.coords.length === 0) return null;
        const name = (f.name || "").toLowerCase();
        const cat = (f.category || "").toLowerCase();
        const isControl = cat === "control" || name.includes("control") || name.startsWith("cp-") || name.startsWith("ctrl-");
        const order = f.controlOrder;
        const isSecondOrder = isControl && order === 2;
        const isSolar = name.startsWith("sp-") || name.includes("solar") || cat.includes("solar") || cat.includes("pole") || cat.includes("light") || name.includes("lamp");
        const isWater = name.includes("water") || name.includes("borehole") || name.includes("tank") || name.includes("hydrant") || cat.includes("water") || cat.includes("utility");

        const defaultColor = isSecondOrder
          ? (theme === "dark" ? "var(--map-control-point-order2, #fbbf24)" : "var(--map-control-point-order2, #d97706)")
          : isControl
            ? (theme === "dark" ? "var(--map-control-point, #34d399)" : "var(--map-control-point, #059669)")
            : isSolar
              ? (theme === "dark" ? "#fbbf24" : "#f59e0b")
              : isWater
                ? (theme === "dark" ? "#38bdf8" : "#0284c7")
                : f.category?.toLowerCase().includes("path") || f.category?.toLowerCase().includes("road")
                  ? theme === "dark"
                    ? "oklch(0.85 0.16 90)"
                    : "oklch(0.55 0.14 70)"
                  : "oklch(0.7 0.18 320)";

        const featureColor = validFeatureColor(f.color) ? f.color : defaultColor;

        const popup = (
          <Popup>
            <div className="text-sm font-sans space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-foreground">{f.name}</span>
                {isSecondOrder && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    2nd-order Control
                  </span>
                )}
                {isControl && !isSecondOrder && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    Control Point
                  </span>
                )}
                {isSolar && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Solar Pole
                  </span>
                )}
                {isWater && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                    Water Utility
                  </span>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {isSecondOrder
                  ? "Second-order geodetic control point"
                  : isControl
                    ? "Survey control station"
                    : isSolar
                      ? "Solar street light / infrastructure pole"
                      : isWater
                        ? "Campus water supply / borehole"
                        : f.category} · {f.type}
              </div>
              <div className="text-xs text-muted-foreground font-mono">
                {f.coords[0][0].toFixed(6)}, {f.coords[0][1].toFixed(6)}
              </div>
            </div>
          </Popup>
        );

        if (f.type === "point") {
          return (
            <Marker
              key={f.id}
              position={f.coords[0]}
              icon={getFeaturePointIcon(f, theme)}
              zIndexOffset={isSecondOrder ? 600 : isControl ? 500 : isSolar ? 450 : 300}
            >
              {popup}
            </Marker>
          );
        }
        if (f.type === "line") {
          return (
            <Polyline
              key={f.id}
              positions={f.coords}
              pathOptions={{
                color: featureColor,
                weight: 4,
                opacity: 0.9,
                lineCap: "round",
                lineJoin: "round",
              }}
            >
              {popup}
            </Polyline>
          );
        }
        return (
          <Polygon
            key={f.id}
            positions={f.coords}
            pathOptions={{
              color: featureColor,
              weight: 2,
              fillColor: featureColor,
              fillOpacity: 0.2,
            }}
          >
            {popup}
          </Polygon>
        );
      })}

      {pendingDraw.length > 0 && (
        <>
          {pendingDraw.map((p, i) => (
            <CircleMarker
              key={i}
              center={p}
              radius={4}
              pathOptions={{ color: pendingColor ?? "oklch(0.78 0.2 320)" }}
            />
          ))}
          {pendingDraw.length > 1 && drawMode === "line" && (
            <Polyline
              positions={pendingDraw}
              pathOptions={{ color: pendingColor ?? "oklch(0.78 0.2 320)", dashArray: "4 4" }}
            />
          )}
        </>
      )}

      <ClickHandler onMapClick={onMapClick} />
      <FlyTo target={flyTarget} />
      <FitRoute route={route} />
      <FocusController target={props.focusTarget ?? null} trigger={props.focusTrigger} />
      {!props.hideRecenter && (
        <RecenterControl
          anchor={userLocation ?? flyTarget}
          className={props.recenterClassName}
        />
      )}
    </MapContainer>
  );
}
