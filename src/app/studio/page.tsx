import Link from "next/link";
import { listTours } from "@/features/content/store";
import { isSignedIn } from "@/features/studio/auth";
import { NewTourForm } from "@/features/studio/NewTourForm";

export default async function StudioHome() {
  // Sign-in is checked here too, not only in the layout: Next.js renders
  // the layout and the page together, so without this the page's data
  // would be sent to signed-out visitors behind the login form (#5).
  if (!(await isSignedIn())) return null;
  const tours = await listTours();

  return (
    <main className="studio__page">
      <h1>Tours</h1>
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
