import { readTour } from "@/features/content/store";
import { saveUploads } from "@/features/studio/server";
import { studioOff } from "@/features/studio/guard";

type Ctx = { params: Promise<{ slug: string }> };

/** Saves phone files (multipart field "files") into raw/<slug>/. */
export async function POST(request: Request, { params }: Ctx) {
  const off = studioOff();
  if (off) return off;
  const { slug } = await params;
  if (!(await readTour(slug))) {
    return Response.json({ error: "No such tour." }, { status: 404 });
  }
  const form = await request.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return Response.json({ error: "No files received." }, { status: 400 });
  }
  return Response.json(await saveUploads(slug, files));
}
