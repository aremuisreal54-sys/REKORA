"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RekoraLogo } from "@/components/rekora-logo";
import { reportError } from "@/lib/monitoring";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, { source: "error-boundary" });
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8fbf9] px-4 py-10 text-center">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-white p-6 shadow-xs">
        <div className="flex justify-center">
          <RekoraLogo />
        </div>
        <h1 className="font-heading text-xl font-bold text-charcoal">
          Something didn&apos;t load properly
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          Your saved records are safe. Please try again, or go back to Home.
        </p>
        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            onClick={reset}
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
          >
            Try again
          </button>
          <Link
            href="/"
            className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
          >
            Back to Home
          </Link>
          <Link
            href="/help"
            className="text-xs font-semibold text-forest hover:underline"
          >
            Still stuck? Contact support
          </Link>
        </div>
      </div>
    </div>
  );
}
