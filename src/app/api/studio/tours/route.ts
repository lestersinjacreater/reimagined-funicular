import { createTour, isSlug, listTours } from "@/features/content/store";
import { studioGuard } from "@/features/studio/auth";
import { fail } from "@/features/studio/http";

/** Lists tours for the Studio. */
export async function GET() {
  const denied = await studioGuard();
  if (denied) return denied;
  try {
    const tours = (await listTours()).map(({ doc, media }) => ({
      slug: doc.slug,
      title: doc.title,
      published: doc.published,
      spots: doc.spots.length,
      media: media.items.length,
    }));
    return Response.json({ tours });
  } catch (error) {
    return fail(error, 500);
  }
}

/** Creates a new, empty tour. Body: { slug, title } */
export async function POST(request: Request) {
  const denied = await studioGuard();
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { slug?: unknown; title?: unknown };
  const slug = String(body.slug ?? "").trim();
  const title = String(body.title ?? "").trim();
  if (!isSlug(slug)) return fail("The link name may only use a-z, 0-9 and dashes.");
  if (!title || title.length > 80) return fail("Give the tour a title.");
  try {
    return Response.json({ doc: await createTour(slug, title) }, { status: 201 });
  } catch (error) {
    return fail(error, 409);
  }
}
