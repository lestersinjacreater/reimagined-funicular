import assert from "node:assert/strict";
import { test } from "node:test";
import { cacheHeaders, mediaAccess } from "./access";

test("published files are public; drafts reach only a signed-in Studio", () => {
  assert.equal(mediaAccess(true, false), "public");
  assert.equal(mediaAccess(true, true), "public");
  assert.equal(mediaAccess(false, true), "studio");
  assert.equal(mediaAccess(false, false), "hidden");
});

test("Vercel keeps public files an hour; never keeps drafts or misses", () => {
  const pub = cacheHeaders("public");
  assert.equal(pub["cache-control"], "public, max-age=31536000, s-maxage=3600, immutable");
  assert.equal(pub["vercel-cdn-cache-control"], "max-age=3600");
  assert.match(cacheHeaders("studio")["cache-control"], /^private\b/);
  assert.equal(cacheHeaders("studio")["vercel-cdn-cache-control"], undefined);
  assert.equal(cacheHeaders("hidden")["cache-control"], "no-store");
});
