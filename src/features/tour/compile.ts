import {
  mediaUrl,
  type MediaItem,
  type MediaManifest,
  type TourDoc,
  type Spot,
} from "@/features/content/schema";
import {
  areaM2,
  fitHeading,
  headingFromCompass,
  planBounds,
  roomAt,
  yawTo,
  type Pt,
} from "@/features/geometry/plan";
import type { Hotspot, Stop, Tour, TourLink } from "./model";

/** Arrows sit a little below eye level, where doorways meet the eye. */
export const LINK_PITCH = -6;

/**
 * Plan heading of a spot's photo. Landmarks win; a compass reading
 * stored in the photo is the fallback (rough indoors).
 */
export function spotHeading(
  spot: Spot,
  pano: MediaItem | undefined,
  northDeg: number
): number | null {
  const fit = fitHeading(spot, spot.landmarks);
  if (fit.heading !== null) return fit.heading;
  if (pano?.poseHeading !== undefined) {
    return headingFromCompass(pano.poseHeading, northDeg);
  }
  return null;
}

/** Turns the tour file + media file into what the viewer draws. */
export function compileTour(doc: TourDoc, media: MediaManifest): Tour {
  const byId = new Map(media.items.map((item) => [item.id, item]));
  const doors = new Map(doc.plan.doors.map((d) => [d.id, d]));

  const spots = doc.spots.filter((s) => byId.get(s.pano)?.kind === "pano");
  const spotById = new Map(spots.map((s) => [s.id, s]));
  const headings = new Map(
    spots.map((s) => [s.id, spotHeading(s, byId.get(s.pano), doc.northDeg)])
  );

  // Connections are two-way: each one becomes an arrow in both photos.
  const links = new Map<string, TourLink[]>();
  const addLink = (from: Spot, to: Spot, via?: string) => {
    const heading = headings.get(from.id);
    if (heading === null || heading === undefined) return;
    const door = via ? doors.get(via) : undefined;
    const target: Pt = door ?? to;
    const list = links.get(from.id) ?? [];
    if (list.some((l) => l.to === to.id)) return;
    list.push({ to: to.id, yaw: yawTo(from, target, heading), pitch: LINK_PITCH });
    links.set(from.id, list);
  };
  for (const c of doc.connections) {
    const a = spotById.get(c.a);
    const b = spotById.get(c.b);
    if (!a || !b || a.id === b.id) continue;
    addLink(a, b, c.via);
    addLink(b, a, c.via);
  }

  const stops: Stop[] = spots.map((spot) => {
    const pano = byId.get(spot.pano)!;
    const room = roomAt(doc.plan.rooms, spot);
    return {
      id: spot.id,
      name: spot.name,
      caption: spot.caption,
      pano: mediaUrl(pano, pano.src),
      panoData: pano.panoData,
      startYaw: spot.startYaw,
      heading: headings.get(spot.id) ?? null,
      x: spot.x,
      y: spot.y,
      roomName: room?.name,
      areaM2: room ? areaM2(room) : undefined,
      takenAt: pano.takenAt,
      links: links.get(spot.id) ?? [],
      hotspots: spot.hotspots.flatMap((h) => resolveHotspot(h, byId)),
    };
  });

  const stopIds = new Set(stops.map((s) => s.id));
  const story = doc.story.filter((id) => stopIds.has(id));

  const panoDates = stops
    .map((s) => s.takenAt?.slice(0, 10))
    .filter((d): d is string => Boolean(d))
    .sort();

  const bounds = planBounds(stops, doc.plan.rooms);
  const firstThumb = spots.map((s) => byId.get(s.pano)?.thumb).find(Boolean);

  return {
    slug: doc.slug,
    title: doc.title,
    area: doc.area,
    summary: doc.summary,
    priceKes: doc.priceKes,
    capturedOn: panoDates.at(-1) ?? null,
    agentName: doc.agentName,
    whatsapp: doc.whatsapp,
    ogImage: media.cover?.src ?? firstThumb ?? null,
    facts: doc.facts,
    story: story.length ? story : stops.map((s) => s.id),
    stops,
    plan:
      doc.plan.rooms.length && bounds
        ? {
            rooms: doc.plan.rooms.map(({ id, name, x, y, w, d }) => ({
              id,
              name,
              x,
              y,
              w,
              d,
            })),
            doors: doc.plan.doors.map(({ id, x, y }) => ({ id, x, y })),
            northDeg: doc.northDeg,
            bounds,
          }
        : null,
  };
}

/** Swaps media ids for URLs; drops hotspots whose media is missing. */
function resolveHotspot(
  h: Spot["hotspots"][number],
  byId: Map<string, MediaItem>
): Hotspot[] {
  const base = {
    id: h.id,
    label: h.label,
    yaw: h.yaw,
    pitch: h.pitch,
    caption: h.caption,
    source: h.source,
  };
  switch (h.kind) {
    case "photo": {
      const m = byId.get(h.media);
      if (!m) return [];
      return [{ ...base, kind: "photo", src: mediaUrl(m, m.src), takenAt: m.takenAt }];
    }
    case "swap": {
      const before = byId.get(h.before);
      const after = byId.get(h.after);
      if (!before || !after) return [];
      return [
        {
          ...base,
          kind: "swap",
          before: mediaUrl(before, before.src),
          after: mediaUrl(after, after.src),
          beforeLabel: h.beforeLabel,
          afterLabel: h.afterLabel,
          beforeTakenAt: before.takenAt,
          afterTakenAt: after.takenAt,
        },
      ];
    }
    case "clip": {
      const m = byId.get(h.media);
      if (!m || m.kind !== "clip") return [];
      return [
        {
          ...base,
          kind: "clip",
          src: mediaUrl(m, m.src),
          poster: m.poster && mediaUrl(m, m.poster),
          takenAt: m.takenAt,
        },
      ];
    }
    case "info":
      return [{ ...base, kind: "info", title: h.title, lines: h.lines }];
  }
}
