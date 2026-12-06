import { finishUpload } from "@/features/media/uploads";
import { ingest, type ClipExtras } from "@/features/media/ingest";
import { studioGuard } from "@/features/studio/auth";
import { fail, refreshTour } from "@/features/studio/http";

type Ctx = { params: Promise<{ id: string }> };

// Big panoramas and HEIC photos can take a while to process.
export const maxDuration = 60;

/** Joins the chunks and processes the file. Body: clip extras (optional). */
export async function POST(request: Request, { params }: Ctx) {
  const denied = await studioGuard();
  if (denied) return denied;
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) return fail("Unknown upload.", 404);
  const extras = (await request.json().catch(() => ({}))) as ClipExtras;
  try {
    const upload = await finishUpload(id);
    const result = await ingest(upload.tour, upload.name, upload.type, upload.data, {
      poster: typeof extras.poster === "string" ? extras.poster.slice(0, 3_000_000) : undefined,
      durationS: Number(extras.durationS) || undefined,
      width: Number(extras.width) || undefined,
      height: Number(extras.height) || undefined,
    });
    refreshTour(upload.tour);
    return Response.json(result);
  } catch (error) {
    return fail(error);
  }
}
