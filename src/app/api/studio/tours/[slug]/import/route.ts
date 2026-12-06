import { readTour } from "@/features/content/store";
import { runImporter, type ImportOptions } from "@/features/studio/server";
import { studioOff } from "@/features/studio/guard";

type Ctx = { params: Promise<{ slug: string }> };

/**
 * Runs the importer. Body (all optional):
 *   {}                          import new files from raw/<slug>/
 *   { only: "id", sweep: 360 }  re-process one panorama
 *   { cover: "id" }             make the link-preview image
 */
export async function POST(request: Request, { params }: Ctx) {
  const off = studioOff();
  if (off) return off;
  const { slug } = await params;
  if (!(await readTour(slug))) {
    return Response.json({ error: "No such tour." }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as ImportOptions;
  const opts: ImportOptions = {};
  const id = /^[a-z0-9][a-z0-9-]{0,63}$/;
  if (body.only !== undefined) {
    if (!id.test(String(body.only))) {
      return Response.json({ error: "Bad media id." }, { status: 400 });
    }
    opts.only = String(body.only);
  }
  if (body.sweep !== undefined) {
    const sweep = Number(body.sweep);
    if (!Number.isFinite(sweep) || sweep < 10 || sweep > 360 || !opts.only) {
      return Response.json({ error: "Sweep must be 10-360, for one item." }, { status: 400 });
    }
    opts.sweep = Math.round(sweep * 10) / 10;
  }
  if (body.cover !== undefined) {
    if (!id.test(String(body.cover))) {
      return Response.json({ error: "Bad media id." }, { status: 400 });
    }
    opts.cover = String(body.cover);
  }
  try {
    return Response.json(await runImporter(slug, opts));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
