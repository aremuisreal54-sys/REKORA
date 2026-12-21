const TONES = [
  "bg-mint-soft text-forest",
  "bg-cream text-charcoal",
  "bg-mint text-forest-dark",
  "bg-[#e7eef7] text-[#2c4a6e]",
];

const SIZES = {
  sm: "h-8 w-8 text-[11px]",
  md: "h-10 w-10 text-xs",
  lg: "h-14 w-14 text-lg",
} as const;

export function initialsFromName(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

function toneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return TONES[hash % TONES.length]!;
}

/**
 * Zoho-style initials avatar used across customers, sales and owing lists.
 */
export function Avatar({
  name,
  size = "md",
  className = "",
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-heading font-bold ${SIZES[size]} ${toneForName(
        name
      )} ${className}`}
    >
      {initialsFromName(name)}
    </span>
  );
}
