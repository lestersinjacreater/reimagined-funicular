import { readTour } from "@/features/content/store";
import { startUpload } from "@/features/media/uploads";
import { studioGuard } from "@/features/studio/auth";
import { fail } from "@/features/studio/http";

type Ctx = { params: Promise<{ slug: string }> };

/** Starts a chunked upload. Body: { name, type, size } */
export async function POST(request: Request, { params }: Ctx) {
  const denied = await studioGuard();
  if (denied) return denied;
  const { slug } = await params;
  if (!(await readTour(slug))) return fail("No such tour.", 404);
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
    type?: unknown;
    size?: unknown;
  };
  const name = String(body.name ?? "").replace(/[\\/]/g, "_").trim() || "file";
  try {
    return Response.json(await startUpload(slug, name, String(body.type ?? ""), Number(body.size)));
  } catch (error) {
    return fail(error);
  }
}
