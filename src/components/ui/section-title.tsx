export function SectionTitle({
  title,
  action,
  count,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold text-charcoal">
        {title}
        {typeof count === "number" && (
          <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[11px] font-bold text-forest">
            {count}
          </span>
        )}
      </h2>
      {action}
    </div>
  );
}
