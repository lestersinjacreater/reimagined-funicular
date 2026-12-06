import { randomBytes } from "node:crypto";
import { db } from "@/features/db/sql";

/**
 * Media files live in Postgres (one service to run). Each upload gets
 * a new random id, so a URL never changes meaning. Who may load a file,
 * and for how long it may be cached, depends on whether its tour is
 * published: see access.ts.
 */

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "video/mp4": "mp4",
};

/** Vercel functions can't send more than 4.5 MB in one response. */
export const MAX_SLICE = 4 * 1024 * 1024;

export async function putFile(tour: string, contentType: string, data: Buffer) {
  const sql = await db();
  const id = randomBytes(12).toString("hex");
  await sql`
    INSERT INTO media_files (id, tour, content_type, size, data)
    VALUES (${id}, ${tour}, ${contentType}, ${data.length}, ${data})`;
  return `/media/${id}.${EXT[contentType] ?? "bin"}`;
}

/** "/media/abc123.jpg" -> "abc123", or null for other URLs. */
export function fileIdOf(url: string | undefined): string | null {
  const m = url && /^\/media\/([a-f0-9]{24})\.[a-z0-9]+/.exec(url);
  return m ? m[1] : null;
}

export async function fileInfo(id: string) {
  const sql = await db();
  const [row] = await sql`
    SELECT f.content_type, f.size,
           coalesce(t.doc->'published' = 'true'::jsonb, false) AS published
    FROM media_files f LEFT JOIN tours t ON t.slug = f.tour
    WHERE f.id = ${id}`;
  return row
    ? {
        contentType: row.content_type as string,
        size: Number(row.size),
        published: Boolean(row.published),
      }
    : null;
}

/** Bytes [start, start + length) of a file. */
export async function readSlice(id: string, start: number, length: number) {
  const sql = await db();
  const [row] = await sql`
    SELECT substring(data from ${start + 1} for ${length}) AS part
    FROM media_files WHERE id = ${id}`;
  return row ? (row.part as Buffer) : null;
}

export async function readFile(id: string) {
  const sql = await db();
  const [row] = await sql`SELECT data FROM media_files WHERE id = ${id}`;
  return row ? (row.data as Buffer) : null;
}

export async function deleteFiles(urls: (string | undefined)[]) {
  const ids = urls.map(fileIdOf).filter((id): id is string => Boolean(id));
  if (ids.length === 0) return;
  const sql = await db();
  await sql`DELETE FROM media_files WHERE id IN ${sql(ids)}`;
}
