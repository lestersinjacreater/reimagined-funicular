"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/studio/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      router.refresh();
      return;
    }
    const data = await res.json().catch(() => ({}));
    setError((data as { error?: string }).error ?? "Couldn't sign in.");
    setBusy(false);
  };

  return (
    <main className="studio__page studio__narrow">
      <form className="new-tour" onSubmit={submit}>
        <h1>Sign in</h1>
        <label className="field">
          <span>Studio password</span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoFocus
          />
        </label>
        {error && <p className="notice notice--error">{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={busy || !password}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="studio__signout"
      onClick={async () => {
        await fetch("/api/studio/logout", { method: "POST" });
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
