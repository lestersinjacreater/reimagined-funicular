import { z } from "zod";

/**
 * The tour files on disk, and the rules they must follow.
 *
 * content/tours/<slug>.json        the tour (the Studio edits this)
 * content/tours/<slug>.media.json  the media (the importer writes this)
 *
 * Plan coordinates are metres. x grows to the right, y grows
 * downwards (like the screen). Bearings are degrees clockwise from
 * the top of the plan. Yaw and pitch are degrees in a photo:
 * yaw 0 is the middle of the panorama, positive yaw turns right,
 * positive pitch looks up.
 */

export const SOURCES = [
  "measured",
  "photographed",
  "agent",
  "illustrative",
] as const;
export const Source = z.enum(SOURCES);
export type Source = z.infer<typeof Source>;

export const SOURCE_LABELS: Record<Source, string> = {
  measured: "Measured",
  photographed: "Photographed",
  agent: "Agent says",
  illustrative: "Illustrative",
};

const Id = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "Use a-z, 0-9 and dashes only");
const Deg = z.number().min(-360).max(360);
const Metres = z.number().min(-500).max(500);
const Size = z.number().positive().max(200);

export const Room = z.object({
  id: Id,
  name: z.string().min(1).max(60),
  x: Metres,
  y: Metres,
  w: Size,
  d: Size,
  ceilingM: z.number().positive().max(20).optional(),
});

export const Door = z.object({
  id: Id,
  label: z.string().max(60).default("Door"),
  x: Metres,
  y: Metres,
});

/** Something visible from a spot whose plan position is known. */
export const Landmark = z.object({
  id: Id,
  label: z.string().max(60),
  x: Metres,
  y: Metres,
  yaw: Deg,
  pitch: Deg,
});

const hotspotBase = {
  id: Id,
  label: z.string().min(1).max(40),
  yaw: Deg,
  pitch: Deg,
  caption: z.string().max(280).optional(),
  source: Source,
};

export const Hotspot = z.discriminatedUnion("kind", [
  z.object({ ...hotspotBase, kind: z.literal("photo"), media: Id }),
  z.object({
    ...hotspotBase,
    kind: z.literal("swap"),
    before: Id,
    after: Id,
    beforeLabel: z.string().min(1).max(30),
    afterLabel: z.string().min(1).max(30),
  }),
  z.object({ ...hotspotBase, kind: z.literal("clip"), media: Id }),
  z.object({
    ...hotspotBase,
    kind: z.literal("info"),
    title: z.string().min(1).max(60),
    lines: z.array(z.string().min(1).max(120)).max(12),
  }),
]);
export type HotspotKind = z.infer<typeof Hotspot>["kind"];

/** A place you stood and shot a panorama. */
export const Spot = z.object({
  id: Id,
  name: z.string().min(1).max(60),
  caption: z.string().max(280).default(""),
  pano: Id,
  x: Metres,
  y: Metres,
  cameraM: z.number().positive().max(5).default(1.5),
  startYaw: Deg.default(0),
  landmarks: z.array(Landmark).default([]),
  hotspots: z.array(Hotspot).default([]),
});

/** Two spots you can walk between, optionally through a door. */
export const Connection = z.object({
  a: Id,
  b: Id,
  via: Id.optional(),
});

export const Fact = z.object({
  label: z.string().min(1).max(40),
  value: z.string().min(1).max(80),
  source: Source,
});

export const TourDoc = z.object({
  version: z.literal(1),
  slug: Id,
  published: z.boolean().default(false),
  title: z.string().min(1).max(80),
  area: z.string().max(80).default(""),
  summary: z.string().max(300).default(""),
  priceKes: z.number().int().nonnegative().nullable().default(null),
  agentName: z.string().max(60).default(""),
  whatsapp: z.string().max(20).default(""),
  /** Compass bearing of the top of the plan (0 = plan top is north). */
  northDeg: Deg.default(0),
  plan: z
    .object({
      rooms: z.array(Room).default([]),
      doors: z.array(Door).default([]),
    })
    .default({ rooms: [], doors: [] }),
  spots: z.array(Spot).default([]),
  connections: z.array(Connection).default([]),
  story: z.array(Id).default([]),
  facts: z.array(Fact).default([]),
});

export type TourDoc = z.infer<typeof TourDoc>;
export type Room = z.infer<typeof Room>;
export type Door = z.infer<typeof Door>;
export type Spot = z.infer<typeof Spot>;
export type Landmark = z.infer<typeof Landmark>;
export type Hotspot = z.infer<typeof Hotspot>;
export type Connection = z.infer<typeof Connection>;
export type Fact = z.infer<typeof Fact>;

export const PanoData = z.object({
  fullWidth: z.number().int().positive(),
  fullHeight: z.number().int().positive(),
  croppedWidth: z.number().int().positive(),
  croppedHeight: z.number().int().positive(),
  croppedX: z.number().int().nonnegative(),
  croppedY: z.number().int().nonnegative(),
});
export type PanoData = z.infer<typeof PanoData>;

export const MediaItem = z.object({
  id: Id,
  kind: z.enum(["pano", "photo", "clip"]),
  src: z.string(),
  thumb: z.string().optional(),
  poster: z.string().optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Local capture time from the file, e.g. 2026-12-06T16:10:00. */
  takenAt: z.string().nullable().default(null),
  original: z.string(),
  sweepDeg: z.number().positive().max(360).optional(),
  sweepSource: z.enum(["xmp", "estimate", "manual"]).optional(),
  panoData: PanoData.optional(),
  /** Compass heading of yaw 0, when the phone recorded one. */
  poseHeading: z.number().optional(),
  durationS: z.number().optional(),
  /** When the importer last wrote the file (cache-busting). */
  updated: z.number().optional(),
});
export type MediaItem = z.infer<typeof MediaItem>;

export const MediaManifest = z.object({
  version: z.literal(1),
  items: z.array(MediaItem).default([]),
  errors: z
    .array(z.object({ original: z.string(), error: z.string() }))
    .default([]),
  cover: z
    .object({ src: z.string(), from: Id })
    .nullable()
    .default(null),
});
export type MediaManifest = z.infer<typeof MediaManifest>;

export const emptyMedia = (): MediaManifest => ({
  version: 1,
  items: [],
  errors: [],
  cover: null,
});

export function newTourDoc(slug: string, title: string): TourDoc {
  return TourDoc.parse({ version: 1, slug, title });
}

/** A media URL that changes whenever the importer rewrites the file. */
export const mediaUrl = (item: Pick<MediaItem, "updated">, url: string) =>
  item.updated ? `${url}?v=${item.updated}` : url;
