import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEvent } from "./events";

const good = {
  tour: "demo",
  event: "hotspot_open",
  session: "3f2a9c1e-77aa-4b5e-9f00-1234567890ab",
  src: "whatsapp",
  data: { stop: "kitchen", hotspot: "tap", seconds: 12, fromList: true },
};

test("a well-formed event passes", () => {
  assert.deepEqual(parseEvent(good), good);
});

test("unknown events, bad slugs and junk sessions are refused", () => {
  assert.equal(parseEvent({ ...good, event: "drop_table" }), null);
  assert.equal(parseEvent({ ...good, tour: "../etc" }), null);
  assert.equal(parseEvent({ ...good, session: "x" }), null);
  assert.equal(parseEvent(null), null);
  assert.equal(parseEvent("hello"), null);
});

test("data is kept small and flat", () => {
  assert.equal(parseEvent({ ...good, data: { nested: { a: 1 } } }), null);
  assert.equal(parseEvent({ ...good, data: { "bad key": 1 } }), null);
  const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, i]));
  assert.equal(parseEvent({ ...good, data: many }), null);
  const long = parseEvent({ ...good, data: { stop: "x".repeat(500) } });
  assert.equal((long?.data.stop as string).length, 100);
});

test("a weird source falls back to direct", () => {
  assert.equal(parseEvent({ ...good, src: "<script>" })?.src, "direct");
});
