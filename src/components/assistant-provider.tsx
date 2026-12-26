"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import dynamic from "next/dynamic";

import {
  DEFAULT_ASSISTANT_SETTINGS,
  loadAssistantSettings,
  saveAssistantSettings,
  type AssistantSettings,
} from "@/lib/assistant-settings";
import { useShakeAssist } from "@/lib/use-shake-assist";
import { SharedReceiptReceiver } from "./shared-receipt-receiver";

// The two sheets are large and only used occasionally. They are mounted only
// while open, so the public pages and everyday screens do not download them.
const VoiceAssistantSheet = dynamic(
  () => import("./voice-assistant-sheet").then((m) => m.VoiceAssistantSheet),
  { ssr: false }
);
const PaymentCaptureSheet = dynamic(
  () => import("./payment-capture-sheet").then((m) => m.PaymentCaptureSheet),
  { ssr: false }
);

interface AssistantContextValue {
  settings: AssistantSettings;
  updateSettings: (patch: Partial<AssistantSettings>) => void;
  openVoiceAssistant: () => void;
  /** Opens Smart Payment Capture, optionally with a screenshot to import. */
  openPaymentCapture: (options?: { initialFile?: File | null }) => void;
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
  const [initialFile, setInitialFile] = useState<File | null>(null);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);

  useEffect(() => {
    setSettings(loadAssistantSettings());
    setSettingsLoaded(true);
  }, []);

  const updateSettings = useCallback((patch: Partial<AssistantSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      // Turning capture off also turns the shake shortcut off: never trigger
      // a feature the owner has disabled.
      if (patch.paymentCaptureEnabled === false) next.shakeAssistEnabled = false;
      saveAssistantSettings(next);
      return next;
    });
  }, []);

  const shake = useShakeAssist({
    enabled:
      settingsLoaded &&
      settings.shakeAssistEnabled &&
      settings.paymentCaptureEnabled,
    sensitivity: settings.shakeSensitivity,
    // While a sheet is open the shake sensor stays off, so a shake that opened
    // capture cannot immediately re-trigger it.
    active: voiceOpen || captureOpen,
    onShake: () => {
      setInitialFile(null);
      setCaptureOpen(true);
    },
  });

  const openVoiceAssistant = useCallback(() => setVoiceOpen(true), []);
  const openPaymentCapture = useCallback(
    (options?: { initialFile?: File | null }) => {
      setInitialFile(options?.initialFile ?? null);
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

      <SharedReceiptReceiver
        captureOpen={captureOpen}
        onFile={(file) => {
          setCaptureNotice(null);
          setInitialFile(file);
          setCaptureOpen(true);
        }}
        onNotice={(message) => {
          setCaptureNotice(message);
          setInitialFile(null);
          setCaptureOpen(true);
        }}
      />

      {voiceOpen && (
        <VoiceAssistantSheet
          open={voiceOpen}
          onClose={() => setVoiceOpen(false)}
          settings={settings}
          onEnableVoice={() => updateSettings({ voiceEnabled: true })}
        />
      )}

      {captureOpen && (
        <PaymentCaptureSheet
          open={captureOpen}
          onClose={() => {
            setCaptureOpen(false);
            setInitialFile(null);
            setCaptureNotice(null);
          }}
          settings={settings}
          onEnableCapture={() =>
            updateSettings({ paymentCaptureEnabled: true })
          }
          initialFile={initialFile}
          onInitialFileHandled={() => setInitialFile(null)}
          notice={captureNotice}
        />
      )}
    </AssistantContext.Provider>
  );
}
