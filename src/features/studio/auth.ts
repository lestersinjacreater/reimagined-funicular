import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * The Studio's lock: one password, set as STUDIO_PASSWORD.
 *
 *  - password set      -> sign in with it (a cookie keeps you in)
 *  - no password, dev  -> open, for working on your own machine
 *  - no password, live -> the Studio stays switched off
 *
 * Changing the password signs everyone out.
 */

const COOKIE = "studio_session";
const DAYS = 30;

export type StudioMode = "login" | "open" | "off";

export function studioMode(): StudioMode {
  if (process.env.STUDIO_PASSWORD) return "login";
  return process.env.NODE_ENV === "development" ? "open" : "off";
}

const secret = () =>
  createHmac("sha256", process.env.STUDIO_PASSWORD ?? "").update("tour-studio-session").digest();

const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");

export function makeToken(now = Date.now()): string {
  const expires = String(now + DAYS * 86_400_000);
  return `${expires}.${sign(expires)}`;
}

export function validToken(token: string | undefined, now = Date.now()): boolean {
  if (!token || !process.env.STUDIO_PASSWORD) return false;
  const [expires, signature] = token.split(".");
  if (!expires || !signature || Number(expires) < now) return false;
  const expected = Buffer.from(sign(expires));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function checkPassword(given: string): boolean {
  const password = process.env.STUDIO_PASSWORD;
  if (!password) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(password).digest();
  return timingSafeEqual(a, b);
}

export async function isSignedIn(): Promise<boolean> {
  const mode = studioMode();
  if (mode === "open") return true;
  if (mode === "off") return false;
  return validToken((await cookies()).get(COOKIE)?.value);
}

export async function signIn(): Promise<void> {
  (await cookies()).set(COOKIE, makeToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DAYS * 86_400,
  });
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** For Studio API routes: null when allowed, else the error response. */
export async function studioGuard(): Promise<Response | null> {
  const mode = studioMode();
  if (mode === "off") {
    return Response.json(
      { error: "The Studio is off. Set STUDIO_PASSWORD to turn it on." },
      { status: 404 }
    );
  }
  if (!(await isSignedIn())) {
    return Response.json({ error: "Please sign in again." }, { status: 401 });
  }
  return null;
}
