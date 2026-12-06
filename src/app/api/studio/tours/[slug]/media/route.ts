import { fixSweep, removeMedia, setCover } from "@/features/media/ingest";
import { studioGuard } from "@/features/studio/auth";
import { MEDIA_ID, fail, refreshTour } from "@/features/studio/http";

type Ctx = { params: Promise<{ slug: string }> };

export const maxDuration = 60;

/**
 * Media actions. Body:
 *   { action: "sweep", id, sweep }  re-shape a panorama
 *   { action: "cover", id }         make the link-preview picture
 *   { action: "remove", id }        delete a photo, pano or clip
 */
export async function POST(request: Request, { params }: Ctx) {
  const denied = await studioGuard();
  if (denied) return denied;
  const { slug } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: unknown;
    id?: unknown;
    sweep?: unknown;
  };
  const id = String(body.id ?? "");
  if (!MEDIA_ID.test(id)) return fail("Bad media id.");
  const origin = new URL(request.url).origin;
  try {
    let media;
    if (body.action === "sweep") {
      const sweep = Math.round(Number(body.sweep) * 10) / 10;
      if (!Number.isFinite(sweep) || sweep < 10 || sweep > 360) {
        return fail("Sweep must be between 10 and 360 degrees.");
      }
      media = await fixSweep(slug, id, sweep, origin);
    } else if (body.action === "cover") {
      media = await setCover(slug, id, origin);
    } else if (body.action === "remove") {
      media = await removeMedia(slug, id);
    } else {
      return fail("Unknown action.");
    }
    refreshTour(slug);
    return Response.json({ media });
  } catch (error) {
    return fail(error);
  }
}
