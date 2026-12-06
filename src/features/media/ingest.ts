import type { MediaItem, MediaManifest } from "@/features/content/schema";
import { readTour, updateMedia } from "@/features/content/store";
import { deleteFiles, fileIdOf, putFile, readFile } from "./files";
import { cleanVideo, localTime, makeCover, makePoster, processImage } from "./process";

/** Turns uploads into tour media, and handles the Studio's media actions. */

const VIDEO_EXT = /\.(mp4|mov|m4v|3gp)$/i;
export const isVideo = (name: string, type: string) =>
  type.startsWith("video/") || VIDEO_EXT.test(name);

const order = { pano: 0, photo: 1, clip: 2 } as const;
const sortItems = (m: MediaManifest) =>
  m.items.sort((a, b) => order[a.kind] - order[b.kind] || a.id.localeCompare(b.id));

const now = () => Math.floor(Date.now() / 1000);
const utcOffset = () => Number(process.env.TOUR_UTC_OFFSET ?? 3);

function idFor(name: string, taken: string[]) {
  const stem = name.replace(/\.[^.]+$/, "");
  const base =
    stem.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) ||
    "item";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

export type ClipExtras = {
  /** A frame the browser grabbed from the clip, as a data URL. */
  poster?: string;
  durationS?: number;
  width?: number;
  height?: number;
};

const posInt = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : fallback;

/** Processes one uploaded file and adds it to the tour's media. */
export async function ingest(
  tour: string,
  name: string,
  type: string,
  data: Buffer,
  extras: ClipExtras = {}
) {
  let item: Omit<MediaItem, "id">;
  if (isVideo(name, type)) {
    const clean = cleanVideo(data);
    const src = await putFile(tour, "video/mp4", clean.data);
    let poster: string | undefined;
    if (extras.poster?.startsWith("data:image/")) {
      const bytes = Buffer.from(extras.poster.split(",")[1] ?? "", "base64");
      if (bytes.length > 0) poster = await putFile(tour, "image/jpeg", await makePoster(bytes));
    }
    item = {
      kind: "clip",
      src,
      poster,
      thumb: poster,
      width: posInt(extras.width, 1280),
      height: posInt(extras.height, 720),
      takenAt: localTime(clean.createdUtc, utcOffset()),
      original: name,
      durationS:
        typeof extras.durationS === "number" && extras.durationS > 0
          ? Math.round(extras.durationS * 10) / 10
          : undefined,
      updated: now(),
    };
  } else {
    const out = await processImage(data);
    item = {
      kind: out.kind,
      src: await putFile(tour, "image/jpeg", out.web),
      thumb: await putFile(tour, "image/jpeg", out.thumb),
      width: out.width,
      height: out.height,
      takenAt: out.takenAt,
      original: name,
      sweepDeg: out.sweepDeg,
      sweepSource: out.sweepSource,
      panoData: out.panoData,
      poseHeading: out.poseHeading,
      updated: now(),
    };
  }

  let added: MediaItem | null = null;
  const media = await updateMedia(tour, (m) => {
    added = { id: idFor(name, m.items.map((i) => i.id)), ...item } as MediaItem;
    m.items.push(added);
    sortItems(m);
  });
  return { item: added!, media };
}

/** The web copy's bytes (built-in demo photos are fetched as files). */
async function webBytes(item: MediaItem, origin: string): Promise<Buffer> {
  const id = fileIdOf(item.src);
  if (id) {
    const bytes = await readFile(id);
    if (bytes) return bytes;
  }
  const res = await fetch(new URL(item.src.split("?")[0], origin));
  if (!res.ok) throw new Error("Can't read that image.");
  return Buffer.from(await res.arrayBuffer());
}

async function findItem(tour: string, id: string) {
  const stored = await readTour(tour);
  if (!stored) throw new Error("No such tour.");
  const item = stored.media.items.find((i) => i.id === id);
  if (!item) throw new Error("No such photo.");
  return { stored, item };
}

/** The Studio's sweep fix: re-shapes a panorama to cover `sweep` degrees. */
export async function fixSweep(tour: string, id: string, sweep: number, origin: string) {
  const { item } = await findItem(tour, id);
  if (item.kind !== "pano") throw new Error("Only panoramas have a sweep.");
  const out = await processImage(await webBytes(item, origin), { sweep });
  const src = await putFile(tour, "image/jpeg", out.web);
  const thumb = await putFile(tour, "image/jpeg", out.thumb);
  const media = await updateMedia(tour, (m) => {
    const i = m.items.findIndex((x) => x.id === id);
    if (i < 0) throw new Error("No such photo.");
    m.items[i] = {
      ...m.items[i],
      src,
      thumb,
      width: out.width,
      height: out.height,
      sweepDeg: out.sweepDeg,
      sweepSource: "manual",
      panoData: out.panoData,
      updated: now(),
    };
  });
  await deleteFiles([item.src, item.thumb]);
  return media;
}

/** Makes the 1200x630 link-preview picture from a photo or panorama. */
export async function setCover(tour: string, id: string, origin: string) {
  const { stored, item } = await findItem(tour, id);
  if (item.kind === "clip") throw new Error("Pick a photo or panorama.");
  const src = await putFile(tour, "image/jpeg", await makeCover(await webBytes(item, origin)));
  const media = await updateMedia(tour, (m) => {
    m.cover = { src, from: id };
  });
  await deleteFiles([stored.media.cover?.src]);
  return media;
}

export async function removeMedia(tour: string, id: string) {
  const { item } = await findItem(tour, id);
  const media = await updateMedia(tour, (m) => {
    m.items = m.items.filter((x) => x.id !== id);
  });
  await deleteFiles([item.src, item.thumb, item.poster]);
  return media;
}
