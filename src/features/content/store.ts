import {
  MediaManifest,
  TourDoc,
  emptyMedia,
  newTourDoc,
  type MediaManifest as MediaManifestT,
  type TourDoc as TourDocT,
} from "./schema";
import { compileTour } from "@/features/tour/compile";
import { db, hasDatabase } from "@/features/db/sql";
import demoDoc from "../../../content/tours/demo.json";
import demoMedia from "../../../content/tours/demo.media.json";

/**
 * Where tours live: the database (DATABASE_URL). Without one, the
 * built-in demo still shows, read-only, so the site is never empty.
 */

export type Stored = { doc: TourDocT; media: MediaManifestT };

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const isSlug = (slug: string) => SLUG.test(slug);

/** Built into the app (its photos are in public/tours/demo/). */
export const BUILT_IN: Stored[] = [
  { doc: TourDoc.parse(demoDoc), media: MediaManifest.parse(demoMedia) },
];

let seeded: Promise<void> | null = null;

/** The database, with the demo copied in the first time it's empty. */
async function tours() {
  const sql = await db();
  seeded ??= (async () => {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM tours`;
    if (n > 0) return;
    for (const t of BUILT_IN) {
      await sql`
        INSERT INTO tours (slug, doc, media)
        VALUES (${t.doc.slug}, ${sql.json(t.doc)}, ${sql.json(t.media)})
        ON CONFLICT (slug) DO NOTHING`;
    }
  })().catch((error) => {
    seeded = null;
    throw error;
  });
  await seeded;
  return sql;
}

function parseRow(row: { doc: unknown; media: unknown }): Stored {
  return { doc: TourDoc.parse(row.doc), media: MediaManifest.parse(row.media) };
}

export async function listTours(): Promise<Stored[]> {
  if (!hasDatabase()) return BUILT_IN;
  const sql = await tours();
  const rows = await sql`SELECT doc, media FROM tours ORDER BY updated_at DESC`;
  return rows.flatMap((row) => {
    try {
      return [parseRow(row as { doc: unknown; media: unknown })];
    } catch {
      return [];
    }
  });
}

export async function readTour(slug: string): Promise<Stored | null> {
  if (!isSlug(slug)) return null;
  if (!hasDatabase()) return BUILT_IN.find((t) => t.doc.slug === slug) ?? null;
  const sql = await tours();
  const [row] = await sql`SELECT doc, media FROM tours WHERE slug = ${slug}`;
  return row ? parseRow(row as { doc: unknown; media: unknown }) : null;
}

export async function createTour(slug: string, title: string): Promise<TourDocT> {
  const sql = await tours();
  const doc = newTourDoc(slug, title);
  const rows = await sql`
    INSERT INTO tours (slug, doc, media)
    VALUES (${slug}, ${sql.json(doc)}, ${sql.json(emptyMedia())})
    ON CONFLICT (slug) DO NOTHING
    RETURNING slug`;
  if (rows.length === 0) throw new Error(`A tour called "${slug}" already exists.`);
  return doc;
}

export async function saveTourDoc(doc: TourDocT): Promise<void> {
  const sql = await tours();
  const rows = await sql`
    UPDATE tours SET doc = ${sql.json(doc)}, updated_at = now()
    WHERE slug = ${doc.slug}
    RETURNING slug`;
  if (rows.length === 0) throw new Error("No such tour.");
}

/**
 * Changes a tour's media list inside a transaction, so uploads that
 * finish at the same moment can't overwrite each other.
 */
export async function updateMedia(
  slug: string,
  change: (media: MediaManifestT) => void
): Promise<MediaManifestT> {
  const sql = await tours();
  return sql.begin(async (tx) => {
    const [row] = await tx`SELECT media FROM tours WHERE slug = ${slug} FOR UPDATE`;
    if (!row) throw new Error("No such tour.");
    const media = MediaManifest.parse(row.media);
    change(media);
    await tx`
      UPDATE tours SET media = ${tx.json(media)}, updated_at = now()
      WHERE slug = ${slug}`;
    return media;
  });
}

/** Published tours, ready for the viewer. */
export async function listPublicTours() {
  const all = await listTours().catch(() => BUILT_IN);
  return all
    .filter((t) => t.doc.published)
    .map((t) => ({ ...t, tour: compileTour(t.doc, t.media) }));
}

export async function loadPublicTour(slug: string) {
  const found = await readTour(slug).catch(() => BUILT_IN.find((t) => t.doc.slug === slug) ?? null);
  if (!found || !found.doc.published) return null;
  return compileTour(found.doc, found.media);
}
