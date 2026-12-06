/**
 * The site's public address, for links that leave it: embed codes and
 * link previews.
 *
 * - NEXT_PUBLIC_SITE_URL wins (use it for a custom domain).
 * - On Vercel, the production domain. Per-deployment URLs can sit
 *   behind Vercel's login, so an embed pointing at one would show a
 *   login wall on agents' websites.
 * - Otherwise empty: the caller uses the browser's own address.
 */
export function siteOrigin(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const host = env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL;
  return host ? `https://${host}` : "";
}
