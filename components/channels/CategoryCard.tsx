"use client";

import { CHANNEL_CATEGORIES } from "@/lib/channel-presets";
import type { ChannelCategory } from "@/lib/types";

/** Clickable card of a channel type; `reason` shows the AI explanation. */
export function CategoryCard({
  category,
  reason,
  selected,
  highlighted,
  onClick,
}: {
  category: ChannelCategory;
  reason?: string;
  selected?: boolean;
  highlighted?: boolean;
  onClick: () => void;
}) {
  const c = CHANNEL_CATEGORIES[category];
  const pal = c.preset.look.palette;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-lg border p-3 min-w-0 transition-colors ${
        selected ? "border-amber-400 bg-amber-400/10" : highlighted ? "border-amber-400/40 bg-white/[0.03] hover:border-amber-400" : "border-white/10 hover:border-white/30"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-2xl leading-none">{c.emoji}</span>
        <span className="font-medium truncate">{c.label}</span>
        <span className="ml-auto flex gap-0.5 shrink-0">
          {[pal.primary, pal.secondary].map((col, i) => (
            <span key={i} className="w-3 h-3 rounded-full border border-white/20" style={{ background: col }} />
          ))}
        </span>
      </div>
      <p className={`text-xs mt-1.5 ${reason ? "text-white/75" : "text-white/45"}`}>{reason || c.description}</p>
    </button>
  );
}

export function PaletteSwatches({ colors, size = "w-4 h-4" }: { colors: string[]; size?: string }) {
  return (
    <span className="inline-flex gap-1">
      {colors.map((c, i) => (
        <span key={i} className={`${size} rounded-full border border-white/20`} style={{ background: c.slice(0, 7) }} />
      ))}
    </span>
  );
}
