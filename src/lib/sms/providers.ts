import { maskPhoneForLog } from "@/lib/phone";

export type SmsProviderName = "termii" | "africastalking" | "console";

export interface SmsSendResult {
  ok: boolean;
  provider: SmsProviderName;
  fallbackUsed?: boolean;
  error?: string;
}

function isTermiiConfigured(): boolean {
  return Boolean(process.env.TERMII_API_KEY?.trim());
}

function isAfricasTalkingConfigured(): boolean {
  return Boolean(
    process.env.AFRICASTALKING_API_KEY?.trim() &&
      process.env.AFRICASTALKING_USERNAME?.trim()
  );
}

export function getConfiguredSmsProvider(): SmsProviderName {
  const configured = process.env.SMS_PROVIDER?.trim().toLowerCase();
  if (configured === "termii" && isTermiiConfigured()) {
    return "termii";
  }
  if (configured === "africastalking" && isAfricasTalkingConfigured()) {
    return "africastalking";
  }
  if (isTermiiConfigured()) {
    return "termii";
  }
  if (isAfricasTalkingConfigured()) {
    return "africastalking";
  }
  return "console";
}

export function formatOtpSmsText(otp: string): string {
  return `Your REKORA sign-in code is ${otp}. It expires in 5 minutes. Do not share this code with anyone.`;
}

async function sendViaTermii(
  phoneE164: string,
  message: string,
  fetchImpl: typeof fetch
): Promise<SmsSendResult> {
  const apiKey = process.env.TERMII_API_KEY?.trim();
  const senderId = process.env.TERMII_SENDER_ID?.trim() || "REKORA";
  const channel = process.env.TERMII_CHANNEL?.trim() || "dnd";

  if (!apiKey) {
    return { ok: false, provider: "termii", error: "Missing TERMII_API_KEY" };
  }

  const toDigits = phoneE164.replace(/^\+/, "");
  const response = await fetchImpl("https://v3.api.termii.com/api/sms/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to: toDigits,
      from: senderId,
      sms: message,
      type: "plain",
      channel,
      api_key: apiKey,
    }),
  });

  if (!response.ok) {
    return {
      ok: false,
      provider: "termii",
      error: `Termii returned HTTP ${response.status}`,
    };
  }

  try {
    const body = (await response.json()) as { code?: string; message?: string };
    if (body?.code && body.code !== "ok") {
      return {
        ok: false,
        provider: "termii",
        error: body.message ?? `Termii error (${body.code})`,
      };
    }
  } catch {
    // Empty or non-JSON 2xx response is treated as accepted.
  }

  return { ok: true, provider: "termii" };
}

async function sendViaAfricasTalking(
  phoneE164: string,
  message: string,
  fetchImpl: typeof fetch
): Promise<SmsSendResult> {
  const apiKey = process.env.AFRICASTALKING_API_KEY?.trim();
  const username = process.env.AFRICASTALKING_USERNAME?.trim();
  const senderId = process.env.AFRICASTALKING_SENDER_ID?.trim();

  if (!apiKey || !username) {
    return {
      ok: false,
      provider: "africastalking",
      error: "Missing Africa's Talking credentials",
    };
  }

  const body = new URLSearchParams({
    username,
    to: phoneE164,
    message,
  });
  if (senderId) {
    body.set("from", senderId);
  }

  const endpoint =
    username === "sandbox"
      ? "https://api.sandbox.africastalking.com/version1/messaging"
      : "https://api.africastalking.com/version1/messaging";

  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      apiKey,
    },
    body: body.toString(),
  });

  if (!response.ok) {
    return {
      ok: false,
      provider: "africastalking",
      error: `Africa's Talking returned HTTP ${response.status}`,
    };
  }

  try {
    const data = (await response.json()) as {
      SMSMessageData?: {
        Recipients?: Array<{ statusCode?: number; status?: string }>;
      };
    };
    const recipient = data?.SMSMessageData?.Recipients?.[0];
    if (recipient && typeof recipient.statusCode === "number" && recipient.statusCode >= 400) {
      return {
        ok: false,
        provider: "africastalking",
        error: recipient.status ?? `Africa's Talking rejected recipient (${recipient.statusCode})`,
      };
    }
  } catch {
    // Non-JSON 2xx response is treated as accepted.
  }

  return { ok: true, provider: "africastalking" };
}

async function dispatchToProvider(
  provider: SmsProviderName,
  phoneE164: string,
  message: string,
  fetchImpl: typeof fetch
): Promise<SmsSendResult> {
  try {
    if (provider === "termii") {
      return await sendViaTermii(phoneE164, message, fetchImpl);
    }
    if (provider === "africastalking") {
      return await sendViaAfricasTalking(phoneE164, message, fetchImpl);
    }
    if (process.env.NODE_ENV !== "production") {
      console.info(`[REKORA SMS dev] Dispatched OTP to ${maskPhoneForLog(phoneE164)}`);
    }
    return { ok: true, provider: "console" };
  } catch (err) {
    return {
      ok: false,
      provider,
      error: err instanceof Error ? err.message : "Network error sending SMS",
    };
  }
}

export async function sendOtpSms(
  phoneE164: string,
  otp: string,
  fetchImpl: typeof fetch = fetch
): Promise<SmsSendResult> {
  const primary = getConfiguredSmsProvider();
  const message = formatOtpSmsText(otp);

  const primaryResult = await dispatchToProvider(
    primary,
    phoneE164,
    message,
    fetchImpl
  );
  if (primaryResult.ok) {
    return primaryResult;
  }

  // Automatic secondary SMS provider failover if configured
  const secondary: SmsProviderName | null =
    primary === "termii" && isAfricasTalkingConfigured()
      ? "africastalking"
      : primary === "africastalking" && isTermiiConfigured()
      ? "termii"
      : null;

  if (!secondary) {
    return primaryResult;
  }

  const secondaryResult = await dispatchToProvider(
    secondary,
    phoneE164,
    message,
    fetchImpl
  );
  if (secondaryResult.ok) {
    return { ...secondaryResult, fallbackUsed: true };
  }

  return primaryResult;
}
