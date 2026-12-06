import { signOut } from "@/features/studio/auth";

export async function POST() {
  await signOut();
  return Response.json({ ok: true });
}
