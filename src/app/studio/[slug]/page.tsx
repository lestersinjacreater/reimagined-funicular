import { notFound } from "next/navigation";
import { readTour } from "@/features/content/store";
import { siteOrigin } from "@/features/site";
import { isSignedIn } from "@/features/studio/auth";
import { LoginForm } from "@/features/studio/LoginForm";
import { StudioEditor } from "@/features/studio/StudioEditor";

type Props = { params: Promise<{ slug: string }> };

export default async function EditTourPage({ params }: Props) {
  // The real lock: Next.js renders the layout and the page together,
  // and when you move between Studio pages it renders only the page.
  // Checking in the layout alone sent the page's data to signed-out
  // visitors (#5).
  if (!(await isSignedIn())) return <LoginForm />;
  const { slug } = await params;
  const found = await readTour(slug);
  if (!found) notFound();
  return <StudioEditor initialDoc={found.doc} initialMedia={found.media} siteUrl={siteOrigin()} />;
}
