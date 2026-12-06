import { notFound } from "next/navigation";
import { readTour } from "@/features/content/store";
import { siteOrigin } from "@/features/site";
import { isSignedIn } from "@/features/studio/auth";
import { StudioEditor } from "@/features/studio/StudioEditor";

type Props = { params: Promise<{ slug: string }> };

export default async function EditTourPage({ params }: Props) {
  // Sign-in is checked here too, not only in the layout: Next.js renders
  // the layout and the page together, so without this the page's data
  // would be sent to signed-out visitors behind the login form (#5).
  if (!(await isSignedIn())) return null;
  const { slug } = await params;
  const found = await readTour(slug);
  if (!found) notFound();
  return <StudioEditor initialDoc={found.doc} initialMedia={found.media} siteUrl={siteOrigin()} />;
}
