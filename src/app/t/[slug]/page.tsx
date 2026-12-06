import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listPublicTours, loadPublicTour } from "@/features/content/store";
import { TourExperience } from "@/features/tour/TourExperience";

type Params = { params: Promise<{ slug: string }> };

// Pages are cached and refreshed whenever the Studio saves a change.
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
  if (!tour) return {};
  const description = tour.summary || `Walk through it: ${tour.area}`;
  const images = tour.ogImage
    ? [tour.ogImage.endsWith("og.jpg") ? { url: tour.ogImage, width: 1200, height: 630 } : { url: tour.ogImage }]
    : [];
  return {
    title: tour.title,
    description,
    openGraph: { title: tour.title, description, type: "website", images },
    twitter: { card: "summary_large_image", title: tour.title, description },
  };
}

export default async function TourPage({ params }: Params) {
  const { slug } = await params;
  const tour = await loadPublicTour(slug);
  if (!tour) notFound();
  return <TourExperience tour={tour} />;
}
