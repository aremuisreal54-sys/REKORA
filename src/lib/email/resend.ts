export function formatOtpEmail(params: {
  otp: string;
  emailActionType?: string;
}): { subject: string; text: string; html: string } {
  const { otp, emailActionType } = params;
  const isSignup =
    emailActionType === "signup" ||
    emailActionType === "email" ||
    emailActionType === "invite" ||
    !emailActionType;

  const subject = isSignup
    ? "Your REKORA confirmation code"
    : "Your REKORA sign-in code";

  const intro = isSignup
    ? "Use this code to confirm your email and finish creating your REKORA account."
    : "Use this code to sign in to REKORA.";

  const text = `${intro}

Your code: ${otp}

This code expires in 5 minutes. If you did not ask for this, you can ignore this email.

REKORA - Your business, in good hands.`;

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fbf9;font-family:Arial,Helvetica,sans-serif;color:#2d3436;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7e3;border-radius:16px;">
      <tr>
        <td style="padding:28px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.08em;color:#1b4332;">REKORA</p>
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#2d3436;">${isSignup ? "Confirm your email" : "Sign in to REKORA"}</h1>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#5f6b6b;">${intro}</p>
          <div style="margin:0 0 20px;padding:18px;border-radius:12px;background:#edf7f2;text-align:center;">
            <span style="display:inline-block;font-size:32px;line-height:1;font-weight:700;letter-spacing:0.28em;color:#1b4332;">${otp}</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#5f6b6b;">This code expires in 5 minutes.</p>
          <p style="margin:0;font-size:13px;line-height:1.6;color:#5f6b6b;">If you did not ask for this, you can ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function isEmailHookConfigured(): boolean {
  return Boolean(
    process.env.SEND_EMAIL_HOOK_SECRET?.trim() ||
      process.env.SUPABASE_AUTH_HOOK_SECRET?.trim()
  );
}

export interface EmailSendResult {
  ok: boolean;
  provider: "resend" | "console";
  error?: string;
  id?: string;
}

export async function sendOtpEmail(params: {
  to: string;
  otp: string;
  emailActionType?: string;
  fetchImpl?: typeof fetch;
}): Promise<EmailSendResult> {
  const { to, otp, emailActionType, fetchImpl = fetch } = params;
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.RESEND_FROM_EMAIL?.trim() || "REKORA <onboarding@resend.dev>";
  const { subject, text, html } = formatOtpEmail({ otp, emailActionType });

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[REKORA email dev] OTP for ${maskEmailForLog(to)}: ${otp}`);
      return { ok: true, provider: "console" };
    }
    return { ok: false, provider: "resend", error: "Missing RESEND_API_KEY" };
  }

  try {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
        html,
      }),
    });

    const data = (await response.json().catch(() => null)) as
      | { id?: string; message?: string; name?: string }
      | null;

    if (!response.ok) {
      const detail =
        data?.message || data?.name || `Resend returned HTTP ${response.status}`;
      return { ok: false, provider: "resend", error: detail };
    }

    return { ok: true, provider: "resend", id: data?.id };
  } catch (err) {
    return {
      ok: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Network error sending email",
    };
  }
}

export function maskEmailForLog(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "[email]";
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}
