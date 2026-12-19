import crypto from "node:crypto";

const MAX_WEBHOOK_AGE_SECONDS = 300;

function decodeHookSecret(secret: string): Buffer {
  const cleaned = secret.replace(/^v1,/, "").replace(/^whsec_/, "").trim();
  return Buffer.from(cleaned, "base64");
}

export function signStandardWebhookPayload(
  secret: string,
  webhookId: string,
  webhookTimestamp: string,
  rawBody: string
): string {
  const key = decodeHookSecret(secret);
  const toSign = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const signature = crypto
    .createHmac("sha256", key)
    .update(toSign, "utf8")
    .digest("base64");
  return `v1,${signature}`;
}

export function verifyStandardWebhookSignature(options: {
  secret: string;
  webhookId: string | null;
  webhookTimestamp: string | null;
  webhookSignature: string | null;
  rawBody: string;
  nowSeconds?: number;
}): boolean {
  const {
    secret,
    webhookId,
    webhookTimestamp,
    webhookSignature,
    rawBody,
    nowSeconds = Math.floor(Date.now() / 1000),
  } = options;

  if (!secret || !webhookId || !webhookTimestamp || !webhookSignature) {
    return false;
  }

  const tsNum = Number(webhookTimestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowSeconds - tsNum) > MAX_WEBHOOK_AGE_SECONDS) {
    return false;
  }

  const expected = signStandardWebhookPayload(
    secret,
    webhookId,
    webhookTimestamp,
    rawBody
  );
  const expectedBuf = Buffer.from(expected, "utf8");

  // Standard Webhooks header may contain space-separated signatures ("v1,abc v1,def")
  const candidates = webhookSignature.trim().split(/\s+/);
  for (const candidate of candidates) {
    const candidateBuf = Buffer.from(candidate, "utf8");
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return true;
    }
  }

  return false;
}
