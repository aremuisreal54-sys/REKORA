import Link from "next/link";
import { WifiOff } from "lucide-react";
import { RekoraLogo } from "@/components/rekora-logo";

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8fbf9] px-4 py-10 text-center">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-border bg-white p-6 shadow-xs">
        <div className="flex justify-center">
          <RekoraLogo />
        </div>
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-cream text-charcoal">
          <WifiOff className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-heading text-xl font-bold text-charcoal">
            You&apos;re offline right now
          </h1>
          <p className="text-sm leading-relaxed text-muted">
            REKORA needs an internet connection so your sales and payments are safely saved and never lost. Connect to mobile data or Wi-Fi, then try again.
          </p>
        </div>
        <Link
          href="/"
          className="block w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
        >
          Try again
        </Link>
      </div>
    </div>
  );
}
