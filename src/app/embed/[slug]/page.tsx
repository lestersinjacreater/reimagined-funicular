import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listPublicTours, loadPublicTour } from "@/features/content/store";
import { TourExperience } from "@/features/tour/TourExperience";

type Params = { params: Promise<{ slug: string }> };

/**
 * The tour for agents' own websites, inside an <iframe>. Same viewer,
 * without the listing extras (price, WhatsApp): the agent's page has
 * those already.
 */
export const revalidate = 3600;

export async function generateStaticParams() {
  try {
    const tours = await listPublicTours();
    return tours.map(({ doc }) => ({ slug: doc.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const tour = await loadPublicTour(slug);
  return tour ? { title: tour.title, robots: { index: false } } : {};
}

export default async function EmbedPage({ params }: Params) {
  const { slug } = await params;
  const tour = await loadPublicTour(slug);
  if (!tour) notFound();
  return <TourExperience tour={tour} mode="embed" />;
}
