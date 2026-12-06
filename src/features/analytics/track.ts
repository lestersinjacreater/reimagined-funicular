/**
 * Buyer events, sent to /api/track with navigator.sendBeacon (it
 * survives the tab closing). The server stores them in Postgres when
 * DATABASE_URL is set. Set NEXT_PUBLIC_TRACK_URL to send elsewhere.
 */

export const TRACK_EVENTS = [
  "tour_open",
  "stop_enter",
  "stop_time",
  "hotspot_open",
  "story_step",
  "map_jump",
  "whatsapp_click",
] as const;

export type TrackEvent = (typeof TRACK_EVENTS)[number];

type Payload = Record<string, string | number | boolean>;

export function track(
  tourSlug: string,
  event: TrackEvent,
  data: Payload = {}
): void {
  if (typeof window === "undefined") return;
  const body = {
    tour: tourSlug,
    event,
    data,
    session: sessionId(tourSlug),
    src: readSource(),
  };

  if (process.env.NODE_ENV !== "production") {
    console.debug("[track]", body);
  }

  const url = process.env.NEXT_PUBLIC_TRACK_URL || "/api/track";
  const json = JSON.stringify(body);
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([json], { type: "application/json" }));
      return;
    }
  } catch {
    // Fall through to fetch.
  }
  void fetch(url, {
    method: "POST",
    body: json,
    headers: { "content-type": "application/json" },
    keepalive: true,
  }).catch(() => {});
}

/** Where the viewer came from: ?src=..., the embedding site, or direct. */
function readSource(): string {
  const src = new URLSearchParams(window.location.search).get("src");
  if (src) return src.slice(0, 40);
  // Inside an agent's website: tag the view with that site's name.
  if (window.self !== window.top) {
    try {
      const host = document.referrer ? new URL(document.referrer).hostname : "";
      return `embed:${host || "unknown"}`.slice(0, 60);
    } catch {
      return "embed";
    }
  }
  return "direct";
}

let memorySession: string | null = null;

/** One id per visit, so reloads don't count as new viewers. */
function sessionId(tourSlug: string): string {
  const key = `tour-session:${tourSlug}`;
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
    const fresh = crypto.randomUUID();
    sessionStorage.setItem(key, fresh);
    return fresh;
  } catch {
    memorySession ??= Math.random().toString(36).slice(2);
    return memorySession;
  }
}
