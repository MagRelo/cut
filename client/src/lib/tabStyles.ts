/**
 * Equal-width folder tabs integrated directly inside a single white card —
 * active tab rises out of the content sheet below and bridges the bottom seam;
 * inactive tabs sit tucked behind it. Aligned to the card's `px-4` content column.
 */
export const tabListClassName = (...extra: string[]) =>
  ["flex items-end gap-1.5 border-b border-slate-300 bg-white px-4 pt-1", ...extra]
    .filter(Boolean)
    .join(" ");

const tabActive = [
  "relative z-10 -mb-px",
  "border-t border-x border-slate-300 border-b border-b-white",
  "bg-white text-slate-900 font-semibold",
  "shadow-[0_-1px_3px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,1)]",
].join(" ");

const tabInactive = [
  "border-t border-x border-slate-300/75 border-b-0",
  "bg-gradient-to-b from-white via-slate-50/70 to-slate-100/70",
  "text-blue-500 font-medium",
  "shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-2px_4px_-1px_rgba(15,23,42,0.07)]",
  "hover:from-white hover:via-white hover:to-slate-50 hover:border-slate-300 hover:text-blue-600",
].join(" ");

const segmentActive = [
  "relative z-10 -mb-px",
  "border-t border-x border-slate-300 border-b border-b-white",
  "bg-white text-slate-900 font-semibold",
  "shadow-[0_-1px_2px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,1)]",
].join(" ");

const segmentInactive = [
  "border-t border-x border-slate-300/75 border-b-0",
  "bg-gradient-to-b from-white via-slate-50/70 to-slate-100/70",
  "text-blue-500 font-medium",
  "shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-2px_3px_-1px_rgba(15,23,42,0.07)]",
  "hover:from-white hover:via-white hover:to-slate-50 hover:border-slate-300 hover:text-blue-600",
].join(" ");

export function tabButtonClassName(selected: boolean, options?: { compact?: boolean }): string {
  const padding = options?.compact
    ? selected
      ? "py-1.5 px-2"
      : "py-1 px-2"
    : selected
      ? "py-2.5 px-2.5"
      : "py-2 px-2.5";
  const base = [
    "flex-1 rounded-t-md",
    padding,
    "text-center text-sm font-display leading-tight",
    "transition-[background-color,border-color,color] focus:outline-none",
  ].join(" ");
  return `${base} ${selected ? tabActive : tabInactive}`;
}

/** Equal-width segment control (e.g. Timeline round picker). */
export function segmentButtonClassName(selected: boolean): string {
  const padding = selected ? "px-1.5 py-1.5" : "px-1.5 py-1";
  const base = [
    "flex-1 rounded-t",
    padding,
    "text-xs font-display leading-tight",
    "transition-[background-color,border-color,color] focus:outline-none",
  ].join(" ");
  return `${base} ${selected ? segmentActive : segmentInactive}`;
}

export function cn(...classes: (string | false | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
