import { randomBytes } from "node:crypto";
import { db } from "@/features/db/sql";

/**
 * Phone files can be 10-50 MB, but a Vercel function accepts at most
 * 4.5 MB per request. So the browser sends files in 3 MB chunks; the
 * last call puts them back together on the server.
 */

export const CHUNK_SIZE = 3 * 1024 * 1024;
export const MAX_UPLOAD = 80 * 1024 * 1024;

export async function startUpload(tour: string, name: string, type: string, size: number) {
  if (!Number.isFinite(size) || size <= 0) throw new Error("Empty file.");
  if (size > MAX_UPLOAD) {
    throw new Error(`${name} is over 80 MB. Keep clips under about 20 seconds.`);
  }
  const sql = await db();
  // Tidy up uploads that were abandoned more than a day ago.
  await sql`DELETE FROM uploads WHERE created_at < now() - interval '1 day'`;
  const id = randomBytes(12).toString("hex");
  const chunks = Math.ceil(size / CHUNK_SIZE);
  await sql`
    INSERT INTO uploads (id, tour, name, type, size, chunks)
    VALUES (${id}, ${tour}, ${name.slice(0, 120)}, ${type.slice(0, 80)}, ${size}, ${chunks})`;
  return { id, chunkSize: CHUNK_SIZE, chunks };
}

export async function putChunk(id: string, index: number, data: Buffer) {
  const sql = await db();
  const [upload] = await sql`SELECT chunks FROM uploads WHERE id = ${id}`;
  if (!upload) throw new Error("Unknown upload.");
  if (!Number.isInteger(index) || index < 0 || index >= upload.chunks) {
    throw new Error("Bad chunk number.");
  }
  if (data.length === 0 || data.length > CHUNK_SIZE) throw new Error("Bad chunk size.");
  await sql`
    INSERT INTO upload_chunks (upload_id, idx, data) VALUES (${id}, ${index}, ${data})
    ON CONFLICT (upload_id, idx) DO UPDATE SET data = EXCLUDED.data`;
}

/** Joins the chunks and removes the upload. The original never stays. */
export async function finishUpload(id: string) {
  const sql = await db();
  const [upload] = await sql`SELECT * FROM uploads WHERE id = ${id}`;
  if (!upload) throw new Error("Unknown upload.");
  const parts = await sql`
    SELECT idx, data FROM upload_chunks WHERE upload_id = ${id} ORDER BY idx`;
  await sql`DELETE FROM uploads WHERE id = ${id}`;
  if (parts.length !== upload.chunks) {
    throw new Error("Some of the file didn't arrive. Try again.");
  }
  const data = Buffer.concat(parts.map((p) => p.data as Buffer));
  if (data.length !== Number(upload.size)) {
    throw new Error("The file arrived the wrong size. Try again.");
  }
  return {
    tour: upload.tour as string,
    name: upload.name as string,
    type: upload.type as string,
    data,
  };
}
