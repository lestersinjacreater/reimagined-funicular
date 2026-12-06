import type { ReactNode } from "react";
import Link from "next/link";
import { hasDatabase } from "@/features/db/sql";
import { isSignedIn, studioMode } from "@/features/studio/auth";
import { LoginForm, SignOutButton } from "@/features/studio/LoginForm";
import "./studio.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tour Studio",
  robots: { index: false, follow: false },
};

function Shell({ children, signOut }: { children: ReactNode; signOut?: boolean }) {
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
          {signOut && <SignOutButton />}
        </nav>
      </header>
      {children}
    </div>
  );
}

export default async function StudioLayout({ children }: { children: ReactNode }) {
  const mode = studioMode();
  if (mode === "off") {
    return (
      <Shell>
        <main className="studio__page studio__narrow">
          <h1>The Studio is switched off</h1>
          <p>
            Add <code>STUDIO_PASSWORD</code> in Vercel (Settings → Environment Variables), then redeploy. Pick a long
            password: it&apos;s the only lock on your Studio.
          </p>
        </main>
      </Shell>
    );
  }
  if (!(await isSignedIn())) {
    return (
      <Shell>
        <LoginForm />
      </Shell>
    );
  }
  if (!hasDatabase()) {
    return (
      <Shell signOut={mode === "login"}>
        <main className="studio__page studio__narrow">
          <h1>Connect a database</h1>
          <p>
            Tours and photos are saved in Postgres. In Vercel, open Storage → Create Database → Neon and connect it to this
            project (it sets <code>DATABASE_URL</code>), then redeploy. On your own machine, put <code>DATABASE_URL</code>{" "}
            in <code>.env.local</code>.
          </p>
        </main>
      </Shell>
    );
  }
  return <Shell signOut={mode === "login"}>{children}</Shell>;
}
