import { checkPassword, signIn, studioMode } from "@/features/studio/auth";

/** Body: { password } */
export async function POST(request: Request) {
  if (studioMode() !== "login") {
    return Response.json({ error: "Sign-in isn't set up." }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const password = typeof body.password === "string" ? body.password : "";
  if (!checkPassword(password)) {
    // A short pause makes guessing the password slow.
    await new Promise((resolve) => setTimeout(resolve, 600));
    return Response.json({ error: "Wrong password." }, { status: 401 });
  }
  await signIn();
  return Response.json({ ok: true });
}
