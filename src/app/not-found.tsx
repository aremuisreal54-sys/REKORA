import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#f8fbf9] px-6 text-center text-charcoal">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-forest">
        REKORA
      </p>
      <h1 className="text-2xl font-bold">We couldn’t find that page</h1>
      <p className="max-w-sm text-sm leading-relaxed text-muted">
        The link may be old, or the page may have moved. You can head back to your
        shop and carry on.
      </p>
      <Link
        href="/"
        className="rounded-xl bg-forest px-5 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
      >
        Back to REKORA
      </Link>
    </main>
  );
}
