/**
 * Who may load an uploaded file, and how long copies may be kept.
 *
 * - Files of a published tour are public. Phones keep them for a year
 *   (a URL's content never changes), but Vercel's network keeps its
 *   copy for an hour only, so unpublishing takes effect within the
 *   hour (decided 2026-12-06, issue #9).
 * - Files of a tour that isn't published reach only a signed-in
 *   Studio, and Vercel's network never keeps them ("private").
 * - Everyone else gets "not found", never cached, so a file shows up
 *   as soon as its tour is published.
 */
export type MediaAccess = "public" | "studio" | "hidden";

export function mediaAccess(published: boolean, signedIn: boolean): MediaAccess {
  if (published) return "public";
  return signedIn ? "studio" : "hidden";
}

export const PUBLIC_CDN_SECONDS = 3600;

export function cacheHeaders(access: MediaAccess): Record<string, string> {
  if (access === "public") {
    return {
      // Browsers keep a year; any other shared cache (say, Cloudflare
      // in front of a custom domain) only an hour, via s-maxage.
      "cache-control": `public, max-age=31536000, s-maxage=${PUBLIC_CDN_SECONDS}, immutable`,
      // Vercel's own cache; takes priority over cache-control there.
      "vercel-cdn-cache-control": `max-age=${PUBLIC_CDN_SECONDS}`,
    };
  }
  if (access === "studio") return { "cache-control": "private, max-age=31536000, immutable" };
  return { "cache-control": "no-store" };
}
