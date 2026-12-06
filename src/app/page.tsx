import Link from "next/link";
import { listPublicTours } from "@/features/content/store";
import { formatKes } from "@/features/tour/format";

export const metadata = {
  title: "House tours",
  description: "Walk through homes before you book a viewing.",
};

/** A simple index of the published tours. */
export default async function Home() {
  const tours = await listPublicTours();

  return (
    <main className="index">
      <header className="index__head">
        <p className="index__kicker">Walk-through tours</p>
        <h1>See the home before you visit.</h1>
      </header>

      {tours.length === 0 ? (
        <p className="index__empty">
          No published tours yet. Run <code>npm run dev</code> and open{" "}
          <code>/studio</code> to make one.
        </p>
      ) : (
        <ul className="index__grid">
          {tours.map(({ doc, tour }) => (
            <li key={doc.slug}>
              <Link href={`/t/${doc.slug}`} className="card">
                {tour.ogImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={tour.ogImage} alt="" className="card__img" />
                )}
                <span className="card__body">
                  <span className="card__price">
                    {tour.priceKes === null
                      ? "Price on request"
                      : formatKes(tour.priceKes)}
                  </span>
                  <span className="card__title">{tour.title}</span>
                  <span className="card__meta">
                    {tour.area} · {tour.stops.length}{" "}
                    {tour.stops.length === 1 ? "spot" : "spots"}
                    {!doc.published && " · draft"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
