import { MAX_SLICE, fileInfo, readFile, readSlice } from "@/features/media/files";
import { hasDatabase } from "@/features/db/sql";

type Ctx = { params: Promise<{ file: string }> };

// Each URL's content never changes (new upload = new id): cache forever.
const CACHE = "public, max-age=31536000, immutable";

/**
 * Serves photos and clips from the database. Videos are sent in slices
 * (HTTP range requests), which is how browsers stream video anyway.
 */
export async function GET(request: Request, { params }: Ctx) {
  const { file } = await params;
  const id = /^([a-f0-9]{24})\.[a-z0-9]+$/.exec(file)?.[1];
  if (!id || !hasDatabase()) return new Response("Not found", { status: 404 });

  const info = await fileInfo(id);
  if (!info) return new Response("Not found", { status: 404 });
  const base = {
    "content-type": info.contentType,
    "cache-control": CACHE,
    "accept-ranges": "bytes",
  };

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range || info.size > MAX_SLICE) {
    let start = range?.[1] ? Number(range[1]) : 0;
    let end = range?.[2] ? Number(range[2]) : info.size - 1;
    if (range && !range[1] && range[2]) {
      // "bytes=-500": the last 500 bytes
      start = Math.max(0, info.size - Number(range[2]));
      end = info.size - 1;
    }
    if (start >= info.size || start > end) {
      return new Response(null, {
        status: 416,
        headers: { "content-range": `bytes */${info.size}` },
      });
    }
    end = Math.min(end, info.size - 1, start + MAX_SLICE - 1);
    const part = await readSlice(id, start, end - start + 1);
    if (!part) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(part), {
      status: 206,
      headers: {
        ...base,
        "content-range": `bytes ${start}-${end}/${info.size}`,
        "content-length": String(part.length),
      },
    });
  }

  const data = await readFile(id);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { ...base, "content-length": String(data.length) },
  });
}
