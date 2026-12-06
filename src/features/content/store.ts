import { promises as fs } from "node:fs";
import path from "node:path";
import {
  MediaManifest,
  TourDoc,
  emptyMedia,
  type TourDoc as TourDocType,
} from "./schema";
import { compileTour } from "@/features/tour/compile";

/**
 * Reads and writes tour files. Server only: the buyer pages use it at
 * build time, the Studio's API routes use it while you edit.
 */

export const ROOT = process.cwd();
export const CONTENT_DIR = path.join(ROOT, "content", "tours");

export const tourFile = (slug: string) => path.join(CONTENT_DIR, `${slug}.json`);
export const mediaFile = (slug: string) =>
  path.join(CONTENT_DIR, `${slug}.media.json`);

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const isSlug = (slug: string) => SLUG.test(slug);

async function readJson(file: string): Promise<unknown | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error(`Can't read ${path.relative(ROOT, file)}: ${error}`);
  }
}

export async function listSlugs(): Promise<string[]> {
  try {
    const names = await fs.readdir(CONTENT_DIR);
    return names
      .filter((n) => n.endsWith(".json") && !n.endsWith(".media.json"))
      .map((n) => n.slice(0, -".json".length))
      .filter(isSlug)
      .sort();
  } catch {
    return [];
  }
}

export async function readTour(slug: string) {
  if (!isSlug(slug)) return null;
  const raw = await readJson(tourFile(slug));
  if (raw === null) return null;
  const parsed = TourDoc.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `content/tours/${slug}.json is invalid: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")} ${i.message}`)
        .join("; ")}`
    );
  }
  const rawMedia = await readJson(mediaFile(slug));
  const media = rawMedia ? MediaManifest.parse(rawMedia) : emptyMedia();
  return { doc: parsed.data, media };
}

export async function readMediaOnly(slug: string) {
  const raw = await readJson(mediaFile(slug));
  return raw ? MediaManifest.parse(raw) : emptyMedia();
}

export async function writeTourDoc(doc: TourDocType): Promise<void> {
  await fs.mkdir(CONTENT_DIR, { recursive: true });
  const file = tourFile(doc.slug);
  const temp = `${file}.tmp`;
  // Write then rename, so a crash never leaves half a file.
  await fs.writeFile(temp, JSON.stringify(doc, null, 2) + "\n");
  await fs.rename(temp, file);
}

/** Tours buyers may see: published ones (and drafts while developing). */
export async function listPublicTours() {
  const showDrafts = process.env.NODE_ENV === "development";
  const tours = [];
  for (const slug of await listSlugs()) {
    const found = await readTour(slug);
    if (found && (found.doc.published || showDrafts)) {
      tours.push({ ...found, tour: compileTour(found.doc, found.media) });
    }
  }
  return tours;
}

export async function loadPublicTour(slug: string) {
  const found = await readTour(slug);
  if (!found) return null;
  if (!found.doc.published && process.env.NODE_ENV !== "development") {
    return null;
  }
  return compileTour(found.doc, found.media);
}
