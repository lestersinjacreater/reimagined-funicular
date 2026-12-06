import Link from "next/link";
import { listSlugs, readTour } from "@/features/content/store";
import { NewTourForm } from "@/features/studio/NewTourForm";

export default async function StudioHome() {
  const tours = [];
  const broken: string[] = [];
  for (const slug of await listSlugs()) {
    try {
      const found = await readTour(slug);
      if (found) tours.push(found);
    } catch {
      broken.push(slug);
    }
  }

  return (
    <main className="studio__page">
      <h1>Tours</h1>
      {broken.map((slug) => (
        <p key={slug} className="notice notice--error">
          content/tours/{slug}.json can&apos;t be read. Fix or delete it.
        </p>
      ))}
      {tours.length > 0 && (
        <ul className="tour-list">
          {tours.map(({ doc, media }) => (
            <li key={doc.slug}>
              <Link href={`/studio/${doc.slug}`} className="tour-tile">
                <span className={doc.published ? "badge badge--live" : "badge badge--draft"}>
                  {doc.published ? "Published" : "Draft"}
                </span>
                <strong>{doc.title}</strong>
                <span className="muted">
                  /t/{doc.slug} · {doc.spots.length} spots · {media.items.length} files
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NewTourForm />
    </main>
  );
}
