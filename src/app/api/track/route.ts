import { parseEvent } from "@/features/analytics/events";
import { hasDatabase, recordEvent } from "@/features/analytics/server";

/** Receives buyer events from the tour pages (navigator.sendBeacon). */
export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > 4000) return new Response(null, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const event = parseEvent(body);
  if (!event) return new Response(null, { status: 400 });

  if (hasDatabase()) {
    try {
      await recordEvent(event);
    } catch (error) {
      console.error("track: could not store the event", error);
      return new Response(null, { status: 503 });
    }
  }
  return new Response(null, { status: 204 });
}
