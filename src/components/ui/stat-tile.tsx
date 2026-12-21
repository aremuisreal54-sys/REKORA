import Link from "next/link";

type Tone = "default" | "positive" | "warning" | "danger" | "inverse";

const VALUE_TONES: Record<Tone, string> = {
  default: "text-charcoal",
  positive: "text-forest",
  warning: "text-amber-700",
  danger: "text-rose-700",
  inverse: "text-white",
};

/**
 * Compact metric tile used on the dashboard, summary and owing screens.
 */
export function StatTile({
  label,
  value,
  hint,
  tone = "default",
  href,
  className = "",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
  href?: string;
  className?: string;
}) {
  const inner = (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        {label}
      </p>
      <p
        className={`mt-1.5 font-heading text-lg font-bold tracking-tight sm:text-xl ${VALUE_TONES[tone]}`}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] leading-snug text-muted">{hint}</p>}
    </>
  );

  const base = `block rounded-2xl border border-border bg-white p-3.5 shadow-xs ${
    href ? "transition hover:border-forest/35" : ""
  } ${className}`;

  return href ? (
    <Link href={href} className={base}>
      {inner}
    </Link>
  ) : (
    <div className={base}>{inner}</div>
  );
}
