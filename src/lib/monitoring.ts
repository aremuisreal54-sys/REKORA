/**
 * Small, provider-agnostic reporting layer for the pilot.
 *
 * Nothing here is a secret: NEXT_PUBLIC_ERROR_REPORTING_ENDPOINT is an ingest
 * URL that the browser may know. If it is blank, events go to the console in a
 * redacted form so a local build is still debuggable.
 *
 * Privacy rule from the technical PRD: logs must not contain phone numbers or
 * amounts. redactSensitive() is applied to every outgoing string.
 */

export type ReportLevel = "info" | "warn" | "error";

export type ReportContext = Record<
  string,
  string | number | boolean | null | undefined
>;

export interface ReportEvent {
  type: "error" | "message" | "metric";
  level: ReportLevel;
  message: string;
  name?: string;
  digest?: string;
  metric?: { name: string; value: number };
  context: Record<string, string | number | boolean>;
  timestamp: string;
  sessionId: string;
}

const MAX_TEXT_LENGTH = 2000;
const MAX_BUFFERED_EVENTS = 25;

function getEndpoint(): string {
  return process.env.NEXT_PUBLIC_ERROR_REPORTING_ENDPOINT?.trim() || "";
}

let sessionId = "";
function getSessionId(): string {
  if (!sessionId) {
    sessionId =
      typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
  return sessionId;
}

/** Remove personal or money values before anything leaves the device. */
export function redactSensitive(input: string): string {
  return input
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/(?:\+?234|0)\d[\d\s-]{7,12}\d/g, "[phone]")
    .replace(/₦\s?[\d,]+(?:\.\d+)?/g, "[amount]")
    .replace(/\bNGN\s?[\d,]+(?:\.\d+)?\b/gi, "[amount]")
    .replace(/\b\d{6}\b/g, "[code]");
}

function cleanText(input: string): string {
  return redactSensitive(input).slice(0, MAX_TEXT_LENGTH);
}

function cleanContext(
  context: ReportContext = {}
): Record<string, string | number | boolean> {
  const output: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(context)) {
    if (value === null || value === undefined) continue;
    if (typeof value === "string") output[key] = cleanText(value);
    else output[key] = value;
  }
  return output;
}

/** Pure builder, exported so sanitisation can be unit-tested. */
export function buildEvent(
  event: Omit<ReportEvent, "timestamp" | "sessionId" | "context"> & {
    context?: ReportContext;
  },
  timestamp = new Date().toISOString()
): ReportEvent {
  return {
    ...event,
    message: cleanText(event.message),
    context: cleanContext(event.context),
    timestamp,
    sessionId: getSessionId(),
  };
}

const buffer: ReportEvent[] = [];

function flush(): void {
  const endpoint = getEndpoint();
  if (!endpoint || buffer.length === 0) return;

  const events = buffer.splice(0, buffer.length);
  void fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events }),
    keepalive: true,
  }).catch(() => {
    // Reporting must never break the app or recurse into itself.
  });
}

function enqueue(event: ReportEvent): void {
  buffer.push(event);
  if (buffer.length > MAX_BUFFERED_EVENTS) buffer.shift();

  if (!getEndpoint()) {
    if (typeof console !== "undefined") {
      console.warn("[rekora:telemetry]", JSON.stringify(event));
    }
    return;
  }
  flush();
}

function describeUnknown(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name || "Error", message: error.message };
  }
  if (typeof error === "string") return { name: "Error", message: error };
  return { name: "Error", message: "Unknown error" };
}

export function reportError(error: unknown, context: ReportContext = {}): void {
  const { name, message } = describeUnknown(error);
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest?: unknown }).digest ?? "")
      : "";

  enqueue(
    buildEvent({
      type: "error",
      level: "error",
      name,
      message,
      ...(digest ? { digest } : {}),
      context,
    })
  );
}

export function reportMessage(
  message: string,
  level: ReportLevel = "info",
  context: ReportContext = {}
): void {
  enqueue(buildEvent({ type: "message", level, message, context }));
}

export function reportMetric(
  name: string,
  value: number,
  context: ReportContext = {}
): void {
  enqueue(
    buildEvent({
      type: "metric",
      level: "info",
      message: `metric:${name}`,
      metric: { name: cleanText(name), value },
      context,
    })
  );
}
