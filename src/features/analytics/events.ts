import { TRACK_EVENTS, type TrackEvent } from "./track";

export type EventInput = {
  tour: string;
  event: TrackEvent;
  session: string;
  src: string;
  data: Record<string, string | number | boolean>;
};

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const KEY = /^[a-z][a-zA-Z0-9_]{0,31}$/;

/**
 * Checks an event posted to /api/track. Anyone on the internet can
 * post there, so only small, well-formed events get through.
 */
export function parseEvent(body: unknown): EventInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.tour !== "string" || !SLUG.test(b.tour)) return null;
  if (!TRACK_EVENTS.includes(b.event as TrackEvent)) return null;
  if (typeof b.session !== "string" || !/^[\w-]{6,64}$/.test(b.session)) {
    return null;
  }
  const src =
    typeof b.src === "string" && /^[\w.:-]{1,60}$/.test(b.src) ? b.src : "direct";

  const data: EventInput["data"] = {};
  const raw = b.data && typeof b.data === "object" ? b.data : {};
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 10) return null;
  for (const [key, value] of entries) {
    if (!KEY.test(key)) return null;
    if (typeof value === "string") data[key] = value.slice(0, 100);
    else if (typeof value === "number" && Number.isFinite(value)) {
      data[key] = Math.max(-1e9, Math.min(1e9, value));
    } else if (typeof value === "boolean") data[key] = value;
    else return null;
  }
  return { tour: b.tour, event: b.event as TrackEvent, session: b.session, src, data };
}
