import type { MediaManifest, TourDoc } from "@/features/content/schema";
import { fitHeading, roomAt } from "@/features/geometry/plan";
import { isPlaceholderPhone } from "@/features/tour/format";

export type Check = {
  level: "ok" | "warn" | "error";
  text: string;
  spot?: string;
};

/**
 * The publish checklist. Errors block publishing; warnings are
 * things a buyer would notice but that don't break the tour.
 */
export function checkTour(doc: TourDoc, media: MediaManifest): Check[] {
  const out: Check[] = [];
  const add = (level: Check["level"], text: string, spot?: string) =>
    out.push({ level, text, spot });
  const byId = new Map(media.items.map((i) => [i.id, i]));
  const connected = new Set(doc.connections.flatMap((c) => [c.a, c.b]));

  if (doc.spots.length === 0) {
    add("error", "Add at least one spot (a panorama you stood in).");
  }
  if (isPlaceholderPhone(doc.whatsapp)) {
    add("error", "Add the agent's WhatsApp number, like 2547XXXXXXXX.");
  } else {
    add("ok", "WhatsApp number set.");
  }
  if (doc.priceKes === null) add("warn", "No price yet.");
  if (!media.cover) {
    add("warn", "No cover image: link previews will use a panorama.");
  }
  if (doc.plan.rooms.length === 0) {
    add("warn", "No floor plan: the minimap and arrows need one.");
  }
  if (doc.facts.length === 0) add("warn", "No key facts yet.");

  const noCaption: string[] = [];
  for (const spot of doc.spots) {
    const pano = byId.get(spot.pano);
    if (!pano || pano.kind !== "pano") {
      add("error", `${spot.name}: its panorama is missing.`, spot.id);
      continue;
    }
    if (!spot.caption.trim()) noCaption.push(spot.name);
    if (doc.plan.rooms.length && !roomAt(doc.plan.rooms, spot)) {
      add("warn", `${spot.name}: the spot is outside every room.`, spot.id);
    }

    const fit = fitHeading(spot, spot.landmarks);
    const linked = connected.has(spot.id);
    if (fit.quality === "none") {
      if (pano.poseHeading !== undefined) {
        add(
          "warn",
          `${spot.name}: using the phone compass. Pin landmarks to be sure.`,
          spot.id
        );
      } else {
        add(
          linked ? "error" : "warn",
          `${spot.name}: pin two landmarks so arrows and the map line up.`,
          spot.id
        );
      }
    } else if (fit.quality === "single") {
      add(
        "warn",
        `${spot.name}: pin a second landmark to check accuracy.`,
        spot.id
      );
    } else {
      const spread = Math.round((fit.spread ?? 0) * 10) / 10;
      const fix = fit.scale ? " Try the sweep fix." : "";
      if (fit.quality === "good") {
        add("ok", `${spot.name}: landmarks agree within ${spread} deg.`, spot.id);
      } else if (fit.quality === "check") {
        add(
          "warn",
          `${spot.name}: landmarks are ${spread} deg apart.${fix}`,
          spot.id
        );
      } else {
        add(
          "error",
          `${spot.name}: landmarks are ${spread} deg apart. Re-measure.${fix}`,
          spot.id
        );
      }
    }

    if (doc.spots.length > 1 && !linked) {
      add("warn", `${spot.name}: not connected to any other spot.`, spot.id);
    }
    for (const h of spot.hotspots) {
      const ids =
        h.kind === "swap" ? [h.before, h.after]
        : h.kind === "photo" || h.kind === "clip" ? [h.media]
        : [];
      if (ids.some((id) => !byId.has(id))) {
        add("error", `${spot.name}: "${h.label}" uses missing media.`, spot.id);
      }
    }
  }

  if (noCaption.length) {
    add("warn", `No caption yet: ${noCaption.join(", ")}.`);
  }
  const inStory = new Set(doc.story);
  const missing = doc.spots.filter((s) => !inStory.has(s.id));
  if (doc.spots.length && missing.length) {
    add(
      "warn",
      `Not in the guided story: ${missing.map((s) => s.name).join(", ")}.`
    );
  }
  for (const e of media.errors) {
    add("warn", `Import problem with ${e.original}: ${e.error}`);
  }
  return out;
}

export const canPublish = (checks: Check[]) =>
  !checks.some((c) => c.level === "error");
