/**
 * Keeps post-auth redirects inside the app. Only single-slash relative paths
 * are allowed, so "//evil.example" or "https://evil.example" cannot escape.
 */
export function sanitizeNextPath(next: string | null | undefined): string {
  if (!next) return "/";
  const trimmed = next.trim();
  if (!trimmed.startsWith("/")) return "/";
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return "/";
  return trimmed;
}
