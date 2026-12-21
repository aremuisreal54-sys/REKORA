import type { DueTone } from "@/lib/due";

const TONES: Record<DueTone, string> = {
  overdue: "bg-rose-50 text-rose-700 border-rose-200",
  soon: "bg-cream text-charcoal border-amber-200",
  later: "bg-[#f3f7f5] text-charcoal/80 border-border",
  none: "bg-[#f3f7f5] text-muted border-border",
};

export function DuePill({
  tone,
  label,
  className = "",
}: {
  tone: DueTone;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONES[tone]} ${className}`}
    >
      {label}
    </span>
  );
}
