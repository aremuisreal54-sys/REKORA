"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEvent {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}
interface SpeechRecognitionErrorEvent {
  error: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type SpeechStatus =
  | "unsupported"
  | "idle"
  | "listening"
  | "error";

export function useSpeechRecognition() {
  const [supported] = useState(() => getRecognitionConstructor() !== null);
  const [status, setStatus] = useState<SpeechStatus>(() =>
    supported ? "idle" : "unsupported"
  );
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTextRef = useRef("");

  const stop = useCallback(() => {
    const recognition = recognitionRef.current;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        // Already stopped.
      }
    }
    setStatus("idle");
  }, []);

  const cancel = useCallback(() => {
    const recognition = recognitionRef.current;
    if (recognition) {
      try {
        recognition.abort();
      } catch {
        // Already aborted.
      }
      recognitionRef.current = null;
    }
    setStatus(supported ? "idle" : "unsupported");
    setInterimTranscript("");
  }, [supported]);

  const getTranscript = useCallback(
    () => finalTextRef.current.trim(),
    []
  );

  /** recognition.stop() is asynchronous; give the browser a moment to deliver
   *  the final chunks, then read the settled transcript. */
  const collectFinal = useCallback(
    async (waitMs = 450): Promise<string> => {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      return finalTextRef.current.trim();
    },
    []
  );

  const start = useCallback(() => {
    const Constructor = getRecognitionConstructor();
    if (!Constructor) {
      setStatus("unsupported");
      setError("Live microphone listening isn't supported in this browser. You can type what you said below.");
      return;
    }

    if (navigator?.mediaDevices?.getUserMedia) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          stream.getTracks().forEach((track) => track.stop());
        })
        .catch(() => {
          setError("Microphone permission was denied. Allow microphone access in your browser, or type what you said instead.");
          setStatus("error");
        });
    }

    const recognition = new Constructor();
    recognition.lang = "en-NG";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    finalTextRef.current = "";
    setTranscript("");
    setInterimTranscript("");
    setError(null);

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result?.[0]?.transcript ?? "";
        if (result?.isFinal) finalChunk += `${text} `;
        else interimChunk += text;
      }
      if (finalChunk) {
        finalTextRef.current = `${finalTextRef.current}${finalChunk}`.trim();
        setTranscript(finalTextRef.current);
      }
      setInterimTranscript(interimChunk.trim());
    };

    recognition.onerror = (event) => {
      const code = event.error;
      if (code === "not-allowed" || code === "service-not-allowed") {
        setError("Microphone permission was denied. Allow microphone access or type what you said instead.");
      } else if (code === "no-speech") {
        setError("I didn't hear anything. Tap the mic and speak again, or type your note.");
      } else if (code === "network") {
        setError("Your connection dropped while listening. Please try again or type your note.");
      } else if (code !== "aborted") {
        setError("Listening was interrupted. Please try again or type your note.");
      }
      setStatus("error");
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setStatus((current) => (current === "listening" ? "idle" : current));
    };

    try {
      recognitionRef.current = recognition;
      recognition.start();
      setStatus("listening");
    } catch {
      setError("Could not start the microphone. Please try again or type your note.");
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore on unmount.
      }
    };
  }, []);

  return {
    supported,
    status,
    transcript,
    interimTranscript,
    error,
    start,
    stop,
    cancel,
    getTranscript,
    collectFinal,
    clearError: () => setError(null),
    setTranscript,
  };
}
