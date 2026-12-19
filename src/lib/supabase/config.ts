export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function getSupportConfig() {
  return {
    whatsapp: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP?.trim() || "",
    email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "support@rekora.app",
  };
}
