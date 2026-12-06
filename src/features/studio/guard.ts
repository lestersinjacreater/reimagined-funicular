/**
 * The Studio writes files on disk, so it only runs on your own
 * machine or Codespace (npm run dev). On the deployed site every
 * Studio page and API answers "not found".
 */
export const studioEnabled = () => process.env.NODE_ENV === "development";

/** For API routes: a 404 response when the Studio is off. */
export function studioOff(): Response | null {
  return studioEnabled()
    ? null
    : Response.json({ error: "Not found" }, { status: 404 });
}
