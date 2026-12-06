import { notFound } from "next/navigation";
import { readTour } from "@/features/content/store";
import { siteOrigin } from "@/features/site";
import { StudioEditor } from "@/features/studio/StudioEditor";

type Props = { params: Promise<{ slug: string }> };

export default async function EditTourPage({ params }: Props) {
  const { slug } = await params;
  const found = await readTour(slug);
  if (!found) notFound();
  return <StudioEditor initialDoc={found.doc} initialMedia={found.media} siteUrl={siteOrigin()} />;
}
