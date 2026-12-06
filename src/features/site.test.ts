import assert from "node:assert/strict";
import { test } from "node:test";
import { siteOrigin } from "./site";

test("a custom domain wins, without a trailing slash", () => {
  assert.equal(
    siteOrigin({ NEXT_PUBLIC_SITE_URL: "https://tours.example.com/", VERCEL_URL: "x.vercel.app" }),
    "https://tours.example.com"
  );
});

test("on Vercel the production domain beats the deployment URL", () => {
  assert.equal(
    siteOrigin({
      VERCEL_PROJECT_PRODUCTION_URL: "reimagined-funicular.vercel.app",
      VERCEL_URL: "reimagined-funicular-abc123-lester.vercel.app",
    }),
    "https://reimagined-funicular.vercel.app"
  );
});

test("unknown elsewhere, so the browser's address is used", () => {
  assert.equal(siteOrigin({}), "");
});
