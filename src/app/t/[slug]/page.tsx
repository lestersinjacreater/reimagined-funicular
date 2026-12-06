import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listPublicTours, loadPublicTour } from "@/features/content/store";
import { TourExperience } from "@/features/tour/TourExperience";
import { formatKes } from "@/features/tour/format";

type Params = { params: Promise<{ slug: string }> };

// Published tours are built ahead of time. Any other link is checked
// when it's opened: drafts and unknown names get "not found".
export async function generateStaticParams() {
  const tours = await listPublicTours();
  return tours.map(({ doc }) => ({ slug: doc.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const tour = await loadPublicTour(slug);
  if (!tour) return {};
  const title =
    tour.priceKes === null ? tour.title : `${tour.title} - ${formatKes(tour.priceKes)}`;
  const description = tour.summary || `Walk through it: ${tour.area}`;
  const images = tour.ogImage
    ? [
        tour.ogImage.endsWith("/og.jpg")
          ? { url: tour.ogImage, width: 1200, height: 630 }
          : { url: tour.ogImage },
      ]
    : [];
  return {
    title,
    description,
    openGraph: { title, description, type: "website", images },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function TourPage({ params }: Params) {
  const { slug } = await params;
  const tour = await loadPublicTour(slug);
  if (!tour) notFound();
  return <TourExperience tour={tour} />;
}
