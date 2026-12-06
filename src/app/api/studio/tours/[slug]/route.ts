import { readTour, writeTourDoc } from "@/features/content/store";
import { TourDoc } from "@/features/content/schema";
import { studioOff } from "@/features/studio/guard";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  const off = studioOff();
  if (off) return off;
  const { slug } = await params;
  const found = await readTour(slug);
  if (!found) return Response.json({ error: "No such tour." }, { status: 404 });
  return Response.json(found);
}

/** Saves the tour file. Body: { doc } */
export async function PUT(request: Request, { params }: Ctx) {
  const off = studioOff();
  if (off) return off;
  const { slug } = await params;
  if (!(await readTour(slug))) {
    return Response.json({ error: "No such tour." }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as { doc?: unknown } | null;
  const parsed = TourDoc.safeParse(body?.doc);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json(
      { error: `Not saved: ${issue.path.join(".") || "tour"} ${issue.message}` },
      { status: 400 }
    );
  }
  if (parsed.data.slug !== slug) {
    return Response.json({ error: "The slug can't change." }, { status: 400 });
  }
  await writeTourDoc(parsed.data);
  return Response.json({ doc: parsed.data });
}
