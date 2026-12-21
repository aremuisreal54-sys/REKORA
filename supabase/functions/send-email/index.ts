import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

interface SendEmailEvent {
  user?: {
    email?: string;
    new_email?: string;
  };
  email_data?: {
    token?: string;
    token_hash?: string;
    token_new?: string;
    token_hash_new?: string;
    email_action_type?: string;
    redirect_to?: string;
    site_url?: string;
  };
}

type EmailContent = {
  subject: string;
  text: string;
  html: string;
};

const RESEND_ENDPOINT = "https://api.resend.com/emails";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "[email]";
  return `${local.slice(0, 1)}***@${domain}`;
}

function hookSecret(): string | null {
  const raw = Deno.env.get("SEND_EMAIL_HOOK_SECRET")?.trim();
  if (!raw) return null;
  return raw.replace(/^v1,/, "").replace(/^whsec_/, "");
}

function emailContent(otp: string, actionType: string | undefined): EmailContent {
  const confirmationActions = ["signup", "invite", "email", "email_change"];
  const isConfirmation = !actionType || confirmationActions.includes(actionType);

  const subject = isConfirmation
    ? "Your REKORA confirmation code"
    : actionType === "recovery"
      ? "Reset your REKORA password"
      : "Your REKORA sign-in code";

  const intro = isConfirmation
    ? "Use this code to confirm your email and finish setting up your REKORA account."
    : actionType === "recovery"
      ? "Use this code to reset your REKORA password."
      : "Use this code to sign in to REKORA.";

  return {
    subject,
    text: `${intro}

Your code: ${otp}

This code expires shortly. If you did not ask for this, you can ignore this email.

REKORA - Your business, in good hands.`,
    html: `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fbf9;font-family:Arial,Helvetica,sans-serif;color:#2d3436;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7e3;border-radius:16px;">
      <tr>
        <td style="padding:28px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.08em;color:#1b4332;">REKORA</p>
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#2d3436;">${isConfirmation ? "Confirm your email" : "Your REKORA code"}</h1>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#5f6b6b;">${intro}</p>
          <div style="margin:0 0 20px;padding:18px;border-radius:12px;background:#edf7f2;text-align:center;">
            <span style="display:inline-block;font-size:32px;line-height:1;font-weight:700;letter-spacing:0.28em;color:#1b4332;">${otp}</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#5f6b6b;">This code expires shortly.</p>
          <p style="margin:0;font-size:13px;line-height:1.6;color:#5f6b6b;">If you did not ask for this, you can ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}

async function sendViaResend(input: {
  apiKey: string;
  from: string;
  to: string;
  content: EmailContent;
}): Promise<{ ok: true; id?: string } | { ok: false; error: string }> {
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        subject: input.content.subject,
        text: input.content.text,
        html: input.content.html,
      }),
    });

    const data = (await response.json().catch(() => null)) as {
      id?: string;
      message?: string;
      name?: string;
    } | null;

    if (!response.ok) {
      const detail =
        data?.message || data?.name || `Resend returned HTTP ${response.status}`;
      return { ok: false, error: detail };
    }

    return { ok: true, id: data?.id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Network error sending email",
    };
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const secret = hookSecret();
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!secret || !apiKey) {
    console.error("[REKORA email hook] Missing Resend or hook secret");
    return json({ error: "Email delivery is not configured." }, 503);
  }

  const rawBody = await req.text();
  let event: SendEmailEvent;
  try {
    const webhook = new Webhook(secret);
    event = webhook.verify(rawBody, Object.fromEntries(req.headers)) as SendEmailEvent;
  } catch (error) {
    console.error(
      "[REKORA email hook] Invalid signature:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "Invalid webhook signature." }, 401);
  }

  const email = event.user?.email?.trim().toLowerCase();
  const actionType = event.email_data?.email_action_type?.trim();
  const otp = event.email_data?.token?.trim() || event.email_data?.token_new?.trim();

  if (!email || !otp) {
    return json({ error: "Missing email address or code." }, 400);
  }

  const from =
    Deno.env.get("RESEND_FROM_EMAIL")?.trim() ||
    "REKORA <onboarding@resend.dev>";

  const result = await sendViaResend({
    apiKey,
    from,
    to: email,
    content: emailContent(otp, actionType),
  });

  if (!result.ok) {
    console.error("[REKORA email hook] Resend failure", {
      email: maskEmail(email),
      error: result.error,
    });
    return json({ error: "Could not send confirmation code." }, 502);
  }

  return json({ ok: true });
});
