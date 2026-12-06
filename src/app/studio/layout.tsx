import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { studioEnabled } from "@/features/studio/guard";
import "./studio.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tour Studio",
  robots: { index: false, follow: false },
};

export default function StudioLayout({ children }: { children: ReactNode }) {
  if (!studioEnabled()) notFound();
  return (
    <div className="studio">
      <header className="studio__bar">
        <Link href="/studio" className="studio__brand">
          Tour Studio
        </Link>
        <nav className="studio__nav">
          <Link href="/studio">Tours</Link>
          <Link href="/studio/stats">Numbers</Link>
          <Link href="/" target="_blank">
            Public site
          </Link>
        </nav>
      </header>
      {children}
    </div>
  );
}
