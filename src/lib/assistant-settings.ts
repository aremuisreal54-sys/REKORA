import type { ShakeSensitivity } from "@/lib/shake";

export type { ShakeSensitivity };

export interface AssistantSettings {
  /** User explicitly opted in to microphone / speech interpretation. */
  voiceEnabled: boolean;
  /** User explicitly opted in to importing and analysing payment screenshots. */
  paymentCaptureEnabled: boolean;
  /** Foreground-only in-app shake shortcut; never works while another app is open. */
  shakeAssistEnabled: boolean;
  shakeSensitivity: ShakeSensitivity;
}

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  voiceEnabled: false,
  paymentCaptureEnabled: false,
  shakeAssistEnabled: false,
  shakeSensitivity: "medium",
};

export const ASSISTANT_SETTINGS_KEY = "rekora_assistant_settings_v1";

export function loadAssistantSettings(): AssistantSettings {
  if (typeof window === "undefined") return DEFAULT_ASSISTANT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(ASSISTANT_SETTINGS_KEY);
    if (!raw) return DEFAULT_ASSISTANT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return {
      voiceEnabled: parsed.voiceEnabled === true,
      paymentCaptureEnabled: parsed.paymentCaptureEnabled === true,
      shakeAssistEnabled: parsed.shakeAssistEnabled === true,
      shakeSensitivity:
        parsed.shakeSensitivity === "low" ||
        parsed.shakeSensitivity === "medium" ||
        parsed.shakeSensitivity === "high"
          ? parsed.shakeSensitivity
          : "medium",
    };
  } catch {
    return DEFAULT_ASSISTANT_SETTINGS;
  }
}

export function saveAssistantSettings(settings: AssistantSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ASSISTANT_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing may block storage; settings still apply for this session.
  }
}
