"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  DEFAULT_ASSISTANT_SETTINGS,
  loadAssistantSettings,
  saveAssistantSettings,
  type AssistantSettings,
} from "@/lib/assistant-settings";
import { useShakeAssist } from "@/lib/use-shake-assist";
import {
  PaymentCaptureSheet,
  type PaymentCaptureInitialImage,
} from "./payment-capture-sheet";
import { VoiceAssistantSheet } from "./voice-assistant-sheet";

interface AssistantContextValue {
  settings: AssistantSettings;
  updateSettings: (patch: Partial<AssistantSettings>) => void;
  openVoiceAssistant: () => void;
  openPaymentCapture: (options?: {
    initialImage?: PaymentCaptureInitialImage | null;
  }) => void;
  requestMotionPermission: () => Promise<boolean>;
  motionPermissionState: "unknown" | "granted" | "denied" | "unsupported";
}

const AssistantContext = createContext<AssistantContextValue | null>(null);

export function useAssistant(): AssistantContextValue {
  const value = useContext(AssistantContext);
  if (!value) {
    throw new Error("useAssistant must be used inside AssistantProvider");
  }
  return value;
}

/**
 * Single host for the voice assistant and smart payment capture flows.
 * Both features share one consent/settings model and can be opened from any
 * screen without navigating away.
 */
export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AssistantSettings>(
    DEFAULT_ASSISTANT_SETTINGS
  );
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [initialImage, setInitialImage] =
    useState<PaymentCaptureInitialImage | null>(null);

  useEffect(() => {
    setSettings(loadAssistantSettings());
    setSettingsLoaded(true);
  }, []);

  const updateSettings = useCallback((patch: Partial<AssistantSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      saveAssistantSettings(next);
      return next;
    });
  }, []);

  const shake = useShakeAssist({
    enabled: settingsLoaded && settings.shakeAssistEnabled && settings.paymentCaptureEnabled,
    sensitivity: settings.shakeSensitivity,
    active: voiceOpen || captureOpen,
    onShake: () => {
      setCaptureOpen(true);
    },
  });

  const openVoiceAssistant = useCallback(() => setVoiceOpen(true), []);
  const openPaymentCapture = useCallback(
    (options?: { initialImage?: PaymentCaptureInitialImage | null }) => {
      if (options?.initialImage) setInitialImage(options.initialImage);
      setCaptureOpen(true);
    },
    []
  );

  const value = useMemo<AssistantContextValue>(
    () => ({
      settings,
      updateSettings,
      openVoiceAssistant,
      openPaymentCapture,
      requestMotionPermission: shake.requestMotionPermission,
      motionPermissionState: shake.permissionState,
    }),
    [
      settings,
      updateSettings,
      openVoiceAssistant,
      openPaymentCapture,
      shake.requestMotionPermission,
      shake.permissionState,
    ]
  );

  return (
    <AssistantContext.Provider value={value}>
      {children}

      <VoiceAssistantSheet
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        settings={settings}
        onEnableVoice={() => updateSettings({ voiceEnabled: true })}
      />

      <PaymentCaptureSheet
        open={captureOpen}
        onClose={() => {
          setCaptureOpen(false);
          setInitialImage(null);
        }}
        settings={settings}
        onEnableCapture={() =>
          updateSettings({ paymentCaptureEnabled: true })
        }
        initialImage={initialImage}
        onInitialImageHandled={() => setInitialImage(null)}
      />
    </AssistantContext.Provider>
  );
}

/** Opens the capture sheet when a screenshot is shared to REKORA via the PWA share target. */
export function CaptureHandoff() {
  const { openPaymentCapture } = useAssistant();

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("capture");
    if (!token || !/^[a-f0-9-]{16,64}$/i.test(token)) return;
    let active = true;
    fetch(`/api/share-target?token=${encodeURIComponent(token)}`)
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as PaymentCaptureInitialImage;
        if (active) openPaymentCapture({ initialImage: data });
      })
      .catch(() => {
        // If the handoff expired, the user can import the screenshot manually.
      })
      .finally(() => {
        // Clean the token from the address bar so a refresh doesn't retry.
        const url = new URL(window.location.href);
        url.searchParams.delete("capture");
        window.history.replaceState(null, "", `${url.pathname}${url.search}`);
      });
    return () => {
      active = false;
    };
  }, [openPaymentCapture]);

  return null;
}
