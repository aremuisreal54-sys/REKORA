"use client";

import { useEffect } from "react";
import { SHARE_NOTICES, takeSharedReceipt } from "@/lib/shared-receipt";

/**
 * Lives inside AssistantProvider. Whenever no sheet is open, it checks for a
 * screenshot shared into the app (Android share menu) and opens Smart Payment
 * Capture with it — also right after a cold start or after signing in. A
 * failed pickup is always explained, never dropped silently.
 */
export function SharedReceiptReceiver({
  captureOpen,
  onFile,
  onNotice,
}: {
  captureOpen: boolean;
  onFile: (file: File) => void;
  onNotice: (message: string) => void;
}) {
  useEffect(() => {
    if (captureOpen) return;
    if (typeof window === "undefined" || !("caches" in window)) return;
    let active = true;

    (async () => {
      // Outcome of the share POST, surfaced once from the address bar.
      const url = new URL(window.location.href);
      const outcome = url.searchParams.get("share");
      if (outcome) {
        url.searchParams.delete("share");
        window.history.replaceState(null, "", `${url.pathname}${url.search}`);
      }
      const notice =
        outcome && outcome !== "received" && outcome in SHARE_NOTICES
          ? SHARE_NOTICES[outcome as keyof typeof SHARE_NOTICES]
          : undefined;
      if (notice) {
        if (active) onNotice(notice);
        return;
      }

      try {
        const pickup = await takeSharedReceipt(window.caches);
        if (!active) return;
        if ("file" in pickup) onFile(pickup.file);
        else if ("expired" in pickup) onNotice(SHARE_NOTICES.failed);
      } catch {
        if (active) onNotice(SHARE_NOTICES.failed);
      }
    })();

    return () => {
      active = false;
    };
    // Runs on mount and again each time a sheet closes, so the next shared
    // receipt (if any) is offered. Callbacks are stable provider functions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captureOpen]);

  return null;
}
