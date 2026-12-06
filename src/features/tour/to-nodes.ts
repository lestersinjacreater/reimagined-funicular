import type { VirtualTourNode } from "@photo-sphere-viewer/virtual-tour-plugin";
import type { Hotspot, Tour } from "@/features/tour/model";

const deg = (value: number) => `${value}deg`;

/** Marker ids carry the stop id so a click maps back to the tour. */
export const markerId = (stopId: string, hotspotId: string) =>
  `${stopId}__${hotspotId}`;

export function parseMarkerId(id: string) {
  const [stopId, hotspotId] = id.split("__");
  return stopId && hotspotId ? { stopId, hotspotId } : null;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function hotspotHtml(hotspot: Pick<Hotspot, "kind" | "label">): string {
  const label = escapeHtml(hotspot.label);
  return (
    `<span class="hs hs--${hotspot.kind}">` +
    `<span class="hs__dot" aria-hidden="true"></span>` +
    `<span class="hs__label">${label}</span>` +
    `</span>`
  );
}

/** Turns the compiled tour into Photo Sphere Viewer tour nodes. */
export function toNodes(tour: Tour): VirtualTourNode[] {
  return tour.stops.map((stop) => ({
    id: stop.id,
    panorama: stop.pano,
    name: stop.name,
    panoData: stop.panoData,
    links: stop.links.map((link) => ({
      nodeId: link.to,
      position: { yaw: deg(link.yaw), pitch: deg(link.pitch) },
    })),
    markers: stop.hotspots.map((hotspot) => ({
      id: markerId(stop.id, hotspot.id),
      position: { yaw: deg(hotspot.yaw), pitch: deg(hotspot.pitch) },
      html: hotspotHtml(hotspot),
      anchor: "center center",
    })),
  }));
}
