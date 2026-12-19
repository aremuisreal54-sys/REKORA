import type { SaleDerivedStatus } from "@/lib/types";

const STATUS_STYLES: Record<
  SaleDerivedStatus,
  { label: string; className: string }
> = {
  paid: {
    label: "Paid",
    className: "bg-mint-soft text-forest border-mint",
  },
  owing: {
    label: "Owing",
    className: "bg-cream text-charcoal border-amber-200",
  },
  overdue: {
    label: "Overdue",
    className: "bg-rose-50 text-rose-800 border-rose-200",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

export function StatusBadge({ status }: { status: SaleDerivedStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.className}`}
    >
      {style.label}
    </span>
  );
}
