import { readTour, saveTourDoc } from "@/features/content/store";
import { TourDoc } from "@/features/content/schema";
import { studioGuard } from "@/features/studio/auth";
import { fail, refreshTour } from "@/features/studio/http";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  const denied = await studioGuard();
  if (denied) return denied;
  const { slug } = await params;
  const found = await readTour(slug);
  if (!found) return fail("No such tour.", 404);
  return Response.json(found);
}

/** Saves the tour. Body: { doc } */
export async function PUT(request: Request, { params }: Ctx) {
  const denied = await studioGuard();
  if (denied) return denied;
  const { slug } = await params;
  const body = (await request.json().catch(() => null)) as { doc?: unknown } | null;
  const parsed = TourDoc.safeParse(body?.doc);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(`Not saved: ${issue.path.join(".") || "tour"} ${issue.message}`);
  }
  if (parsed.data.slug !== slug) return fail("The link name can't change.");
  try {
    await saveTourDoc(parsed.data);
  } catch (error) {
    return fail(error, 404);
  }
  refreshTour(slug);
  return Response.json({ doc: parsed.data });
}
