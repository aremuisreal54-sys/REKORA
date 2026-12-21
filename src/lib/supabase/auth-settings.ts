import { isSupabaseConfigured } from "./config";

export interface SupabaseAuthSettings {
  googleEnabled: boolean;
  phoneEnabled: boolean;
  emailEnabled: boolean;
}

const UNAVAILABLE: SupabaseAuthSettings = {
  googleEnabled: false,
  phoneEnabled: false,
  emailEnabled: false,
};

/**
 * Reads the project's public auth settings so the UI knows whether Google
 * OAuth has been switched on in the Supabase dashboard.
 */
export async function getSupabaseAuthSettings(): Promise<SupabaseAuthSettings> {
  if (!isSupabaseConfigured()) {
    return UNAVAILABLE;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim().replace(/\/$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim();

  try {
    const response = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      cache: "no-store",
    });
    if (!response.ok) {
      return UNAVAILABLE;
    }

    const data = (await response.json()) as {
      external?: Record<string, boolean | undefined>;
    };
    const external = data.external ?? {};

    return {
      googleEnabled: Boolean(external.google),
      phoneEnabled: Boolean(external.phone),
      emailEnabled: Boolean(external.email),
    };
  } catch {
    return UNAVAILABLE;
  }
}
