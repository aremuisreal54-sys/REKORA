"use client";

import { useEffect } from "react";
import { reportError, reportMetric } from "@/lib/monitoring";

/**
 * Mounted once in the root layout. Captures otherwise-unseen client failures
 * and a couple of low-cardinality performance signals for the pilot.
 * All payloads pass through monitoring.ts redaction before being sent.
 */
export function Telemetry() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      reportError(event.error ?? event.message, { source: "window.error" });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      reportError(event.reason, { source: "unhandledrejection" });
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    const PerformanceObserverClass =
      typeof window !== "undefined" ? window.PerformanceObserver : undefined;

    let observer: PerformanceObserver | undefined;
    if (PerformanceObserverClass) {
      try {
        observer = new PerformanceObserverClass((list) => {
          for (const entry of list.getEntries()) {
            if (entry.entryType === "largest-contentful-paint") {
              reportMetric("lcp_ms", Math.round(entry.startTime), {
                route: "app",
              });
            }
          }
        });
        observer.observe({ type: "largest-contentful-paint", buffered: true });
      } catch {
        // Older browsers may not support the buffered option; ignore.
      }
    }

    const paint = performance.getEntriesByType("paint");
    const firstContentful = paint.find((entry) => entry.name === "first-contentful-paint");
    if (firstContentful) {
      reportMetric("fcp_ms", Math.round(firstContentful.startTime), {
        route: "app",
      });
    }

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      observer?.disconnect();
    };
  }, []);

  return null;
}
