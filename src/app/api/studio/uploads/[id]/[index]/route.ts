import { putChunk } from "@/features/media/uploads";
import { studioGuard } from "@/features/studio/auth";
import { fail } from "@/features/studio/http";

type Ctx = { params: Promise<{ id: string; index: string }> };

/** One chunk of a file (raw bytes, at most 3 MB). */
export async function PUT(request: Request, { params }: Ctx) {
  const denied = await studioGuard();
  if (denied) return denied;
  const { id, index } = await params;
  if (!/^[a-f0-9]{24}$/.test(id)) return fail("Unknown upload.", 404);
  try {
    await putChunk(id, Number(index), Buffer.from(await request.arrayBuffer()));
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
