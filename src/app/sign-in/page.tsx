import Link from "next/link";
import { RekoraLogo } from "@/components/rekora-logo";
import { SignInForm } from "@/components/sign-in-form";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getSupabaseAuthSettings } from "@/lib/supabase/auth-settings";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; mode?: string }>;
}) {
  const configured = isSupabaseConfigured();
  const params = await searchParams;
  const authSettings = configured
    ? await getSupabaseAuthSettings()
    : { googleEnabled: false, phoneEnabled: false, emailEnabled: false };
  const defaultMode = params.mode === "create" ? "create-account" : "sign-in";

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#f8fbf9] px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="flex justify-center">
            <RekoraLogo />
          </div>
          <h1 className="mt-4 font-heading text-2xl font-bold text-charcoal">
            Create account or sign in
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Use your Nigerian phone number, Google email, or an email code to open
            your business records.
          </p>
        </div>

        <SignInForm
          supabaseConfigured={configured}
          initialError={params.error}
          defaultMode={defaultMode}
          googleEnabled={authSettings.googleEnabled}
        />

        <p className="text-center text-[11px] leading-relaxed text-muted">
          We only store the records you enter. Read our{" "}
          <Link href="/privacy" className="font-semibold text-forest hover:underline">
            privacy &amp; data note
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
