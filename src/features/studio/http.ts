import { revalidatePath } from "next/cache";

/** Small helpers shared by the Studio's API routes. */

export const fail = (error: unknown, status = 400) =>
  Response.json(
    { error: error instanceof Error ? error.message : String(error) },
    { status }
  );

/** Refreshes the cached public pages of a tour after a change. */
export function refreshTour(slug: string) {
  revalidatePath(`/t/${slug}`);
  revalidatePath(`/embed/${slug}`);
  revalidatePath("/");
}

export const MEDIA_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
