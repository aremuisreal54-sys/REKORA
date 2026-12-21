import Link from "next/link";

export function RekoraLogo({
  compact = false,
  href = "/",
}: {
  compact?: boolean;
  href?: string;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 focus:outline-none"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest shadow-xs">
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className="h-6 w-6"
          aria-hidden="true"
        >
          <path
            d="M7 10C7 8.34315 8.34315 7 10 7H22C23.6569 7 25 8.34315 25 10V18C25 19.6569 23.6569 21 22 21H14L9 25.5V21H10C8.34315 21 7 19.6569 7 18V10Z"
            fill="#BDE8D3"
          />
          <path
            d="M11.5 14.2L14.5 17.2L20.5 11.2"
            stroke="#176B52"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {!compact && (
        <span className="font-heading text-lg font-bold tracking-tight text-charcoal">
          REKORA
        </span>
      )}
    </Link>
  );
}
