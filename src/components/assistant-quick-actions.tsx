"use client";

import { Mic, ScanLine } from "lucide-react";
import { useAssistant } from "./assistant-provider";

/** Compact dashboard entry points for both AI-assisted flows. */
export function AssistantQuickActions() {
  const { openVoiceAssistant, openPaymentCapture } = useAssistant();

  return (
    <div className="relative mt-2.5 grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={openVoiceAssistant}
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-forest-dark/40 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-forest-dark/70"
      >
        <Mic className="h-4 w-4 text-mint" />
        <span>Speak a sale</span>
      </button>
      <button
        type="button"
        onClick={() => openPaymentCapture()}
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-forest-dark/40 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-forest-dark/70"
      >
        <ScanLine className="h-4 w-4 text-mint" />
        <span>Import receipt</span>
      </button>
    </div>
  );
}
