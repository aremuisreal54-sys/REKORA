"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export function NetworkStatusBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-200 bg-cream px-4 py-2 text-xs font-semibold text-charcoal"
    >
      <div className="mx-auto flex max-w-xl items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
        <span>
          No internet connection. Your typed entries stay on screen — connect to save.
        </span>
      </div>
    </div>
  );
}
