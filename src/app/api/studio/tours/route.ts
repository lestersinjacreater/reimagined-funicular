import { promises as fs } from "node:fs";
import { isSlug, listSlugs, readTour, writeTourDoc } from "@/features/content/store";
import { newTourDoc } from "@/features/content/schema";
import { rawDir } from "@/features/studio/server";
import { studioOff } from "@/features/studio/guard";

/** Lists tours for the Studio. */
export async function GET() {
  const off = studioOff();
  if (off) return off;
  const tours = [];
  for (const slug of await listSlugs()) {
    const found = await readTour(slug).catch(() => null);
    if (found) {
      tours.push({
        slug,
        title: found.doc.title,
        published: found.doc.published,
        spots: found.doc.spots.length,
        media: found.media.items.length,
      });
    }
  }
  return Response.json({ tours });
}

/** Creates a new, empty tour. Body: { slug, title } */
export async function POST(request: Request) {
  const off = studioOff();
  if (off) return off;
  const body = (await request.json().catch(() => ({}))) as {
    slug?: string;
    title?: string;
  };
  const slug = String(body.slug ?? "").trim();
  const title = String(body.title ?? "").trim();
  if (!isSlug(slug)) {
    return Response.json(
      { error: "The link name may only use a-z, 0-9 and dashes." },
      { status: 400 }
    );
  }
  if (!title || title.length > 80) {
    return Response.json({ error: "Give the tour a title." }, { status: 400 });
  }
  if ((await listSlugs()).includes(slug)) {
    return Response.json(
      { error: `A tour called "${slug}" already exists.` },
      { status: 409 }
    );
  }
  const doc = newTourDoc(slug, title);
  await writeTourDoc(doc);
  await fs.mkdir(rawDir(slug), { recursive: true });
  return Response.json({ doc }, { status: 201 });
}
