"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderStatus = "idle" | "recording" | "error";

/**
 * MediaRecorder mime preferences mapped to the audio formats Gemini accepts:
 * webm/opus (Chrome, Android), mp4/AAC (Safari, iOS — uploaded as audio/m4a),
 * ogg/opus (Firefox). First supported option wins.
 */
const PREFERRED_MIME_TYPES = [
  { recorder: "audio/webm;codecs=opus", upload: "audio/webm" },
  { recorder: "audio/webm", upload: "audio/webm" },
  { recorder: "audio/mp4", upload: "audio/m4a" },
  { recorder: "audio/ogg;codecs=opus", upload: "audio/ogg" },
];

export function pickRecorderMimeType(): { recorder: string; upload: string } | null {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return null;
  }
  for (const option of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported?.(option.recorder)) return option;
  }
  return null;
}

/**
 * Records a short voice note and returns it as base64 for /api/ai/interpret-voice.
 * Used when the browser has no SpeechRecognition (e.g. Firefox, older Safari).
 */
export function useVoiceRecorder() {
  const [supported] = useState(() => pickRecorderMimeType() !== null);
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const mimeTypeRef = useRef<{ recorder: string; upload: string } | null>(null);

  const cleanup = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setStatus("error");
      setError(
        "Recording isn't supported in this browser. Please type your note below."
      );
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = mimeTypeRef.current ?? pickRecorderMimeType();
      mimeTypeRef.current = mime;
      const recorder =
        mime && MediaRecorder.isTypeSupported?.(mime.recorder)
          ? new MediaRecorder(stream, { mimeType: mime.recorder })
          : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.start();
      recorderRef.current = recorder;
      setStatus("recording");
      return true;
    } catch {
      cleanup();
      setStatus("error");
      setError(
        "Microphone permission was denied. Allow microphone access, or type what you said instead."
      );
      return false;
    }
  }, [cleanup]);

  const stop = useCallback((): Promise<{
    base64: string;
    mimeType: string;
  } | null> => {
    const recorder = recorderRef.current;
    if (!recorder) return Promise.resolve(null);
    return new Promise((resolve) => {
      recorder.onstop = () => {
        const uploadMime = mimeTypeRef.current?.upload ?? "audio/webm";
        const blob = new Blob(chunksRef.current, { type: uploadMime });
        cleanup();
        setStatus("idle");
        if (!blob.size) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result ?? "");
          const comma = result.indexOf(",");
          resolve({
            base64: comma >= 0 ? result.slice(comma + 1) : result,
            mimeType: uploadMime,
          });
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      };
      try {
        recorder.stop();
      } catch {
        cleanup();
        setStatus("idle");
        resolve(null);
      }
    });
  }, [cleanup]);

  const cancel = useCallback(() => {
    try {
      recorderRef.current?.stop();
    } catch {
      // Already stopped.
    }
    cleanup();
    setStatus("idle");
  }, [cleanup]);

  useEffect(() => () => cancel(), [cancel]);

  return { supported, status, error, start, stop, cancel };
}
