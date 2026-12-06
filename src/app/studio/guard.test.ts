import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// Each Studio page must check sign-in itself before loading data: the
// layout's check doesn't stop a page's data from being sent (#5).
test("every Studio page checks sign-in", () => {
  const dir = join(process.cwd(), "src/app/studio");
  const pages = readdirSync(dir, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith("page.tsx"));
  assert.ok(pages.length >= 2, "found the Studio pages");
  for (const page of pages) {
    const source = readFileSync(join(dir, page), "utf8");
    assert.match(source, /await isSignedIn\(\)/, `${page} must check sign-in`);
  }
});
