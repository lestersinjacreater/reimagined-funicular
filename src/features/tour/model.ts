/**
 * What the buyer-facing viewer reads. It is compiled from the
 * tour file and the media file (see compile.ts), so everything
 * here is ready to draw: URLs resolved, angles worked out.
 *
 * Angles are degrees. Yaw 0 is the middle of the panorama,
 * positive yaw turns right, positive pitch looks up.
 */

import type { PanoData, Source } from "@/features/content/schema";

export type { PanoData, Source };

type HotspotBase = {
  id: string;
  label: string;
  yaw: number;
  pitch: number;
  caption?: string;
  source: Source;
};

export type PhotoHotspot = HotspotBase & {
  kind: "photo";
  src: string;
  takenAt: string | null;
};

export type SwapHotspot = HotspotBase & {
  kind: "swap";
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
  beforeTakenAt: string | null;
  afterTakenAt: string | null;
};

export type ClipHotspot = HotspotBase & {
  kind: "clip";
  src: string;
  poster?: string;
  takenAt: string | null;
};

export type InfoHotspot = HotspotBase & {
  kind: "info";
  title: string;
  lines: string[];
};

export type Hotspot = PhotoHotspot | SwapHotspot | ClipHotspot | InfoHotspot;

/** An arrow to another stop, already placed in this photo. */
export type TourLink = { to: string; yaw: number; pitch: number };

export type Stop = {
  id: string;
  name: string;
  caption: string;
  pano: string;
  panoData?: PanoData;
  startYaw: number;
  /** Plan bearing of yaw 0, null when no landmarks are pinned. */
  heading: number | null;
  x: number;
  y: number;
  roomName?: string;
  areaM2?: number;
  takenAt: string | null;
  links: TourLink[];
  hotspots: Hotspot[];
};

export type Fact = { label: string; value: string; source: Source };

export type PlanView = {
  rooms: { id: string; name: string; x: number; y: number; w: number; d: number }[];
  doors: { id: string; x: number; y: number }[];
  northDeg: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
};

export type Tour = {
  slug: string;
  title: string;
  area: string;
  summary: string;
  priceKes: number | null;
  /** Date of the newest panorama, YYYY-MM-DD. */
  capturedOn: string | null;
  agentName: string;
  whatsapp: string;
  ogImage: string | null;
  facts: Fact[];
  story: string[];
  stops: Stop[];
  plan: PlanView | null;
};
