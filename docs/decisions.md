# Decisions

What's been decided, when and why. Newest at the bottom. When a
decision changes, add a new entry that says what it replaces; don't
rewrite history.

## 2026-12-05: Walkable tours, not heavy 3D

**Decision:** tours are phone panoramas joined into a guided walk,
with a floor plan that shows where you are and which way you're
facing, plus details to tap (photos, clips, day/evening, facts).
No 3D models or point clouds.

**Why:** buyers look on phones, often on mobile data. A guided walk
answers what they want to know (layout, size, what it feels like)
without big downloads, special cameras or slow processing.

## 2026-12-05: Phone capture before buying cameras

**Decision:** start with Lester's room shot on a phone, then a house
with a 360 camera (an Insta360), and only later a 3D camera.

**Why:** learn what agents and buyers need with what's already in a
pocket, and spend on gear only once the software has proved itself.

## 2026-12-05: WhatsApp for leads

**Decision:** a tour can show a WhatsApp button with a ready-made
message to the agent. It only appears when the tour has a number.

**Why:** agents and buyers already talk on WhatsApp; one tap from the
tour to a conversation is the shortest path to a viewing.

## 2026-12-06: Software first

**Decision:** build the software to a deployable MVP before shooting
real houses. Shoot only to test during development.

**Why:** a working tool makes the shoots count: every shoot then
tests the real flow instead of waiting on unfinished software.

## 2026-12-06: Agents link buyers from social media

**Decision:** agents are the customers and buyers are the viewers.
Agents post the house on social media (or embed the tour on their
site) and send buyers to the tour. The product makes content for
agents; it doesn't sell houses. Price, agent name and WhatsApp are
optional on each tour.

**Why:** that's how agents already market houses. The tour has to
fit into their posts and websites, not replace them.

## 2026-12-06: Vercel + Neon

**Decision:** host on Vercel; keep tours, uploaded media and visitor
numbers in Neon Postgres (media in the database for now). One Studio
password, editing in the browser.

**Why:** one place for everything, free tiers to start, and nothing
to install. Limits to watch: Neon's free plan has 1 GB per project
(move media to object storage as it grows), and Vercel's Hobby plan
is for non-commercial use (move to Pro before charging agents).

## 2026-12-06: How we build

**Decision:** the repo is the project's memory (CLAUDE.md and this
file), GitHub Issues is the to-do list, and CI, the daily live check
and preview links protect the live site. Lester decides, shoots,
tests on real phones and merges; Claude builds and never merges.

**Why:** work shouldn't depend on chat history, and nothing should
reach the live site without passing tests and Lester's review.

## 2026-12-06: Claude ships straight to production

**Decision:** Claude is the main engineer and ships changes to
production itself: each change goes through a PR, and Claude merges
it as soon as CI is green (Vercel then deploys `main`). Lester no
longer reviews before release; he checks what shipped on his phone
and sets the priorities. This replaces "Lester merges" in "How we
build" above.

**Why:** Lester's call, for speed. The safeguards that stay: CI must
pass before anything lands on `main`, an independent reviewer agent
checks big changes, the live check runs after every release, and a
bad release is reverted first and investigated after. Claude still
asks Lester before anything that costs money, heavy dependencies,
deleting real data, or breaking existing tour links or embed codes.

## 2026-12-06: Node 26, pinned

**Decision:** `package.json` pins Node to `26.x`. Vercel and CI both
run it.

**Why:** the old range (`>=20.9`) let Vercel move to each new major
version by itself, and a surprise upgrade can break the live site
with no change to our code.

## 2026-12-06: Previews get their own database

**Decision:** PR previews use a separate Neon branch called `preview`
instead of the live database. Neon's integration is connected for
Production only; Preview's `DATABASE_URL` points at the branch.

**Why:** a preview on the live database could change live tables
before anything is merged, put test tours on the live site, mix test
visits into the stats, and let a buggy preview damage real tours.

## 2026-12-06: Unpublished tours' photos stop loading

**Decision:** when a tour is unpublished, its photos and clips stop
loading for the public within an hour. Files of tours that aren't
published are only served to a signed-in Studio.

**Why:** agents unpublish a house when it's sold or the owner asks,
and its photos shouldn't stay reachable. A visitor's own browser may
still keep what it already showed them, and WhatsApp and Facebook
keep their own copy of a shared link's preview image.

## 2026-12-06: Only the Studio and the viewer

**Decision:** the product is two things: a Studio that makes the
tour and a viewer that shows it. Removed: WhatsApp button, price,
agent name, key facts, source tags, and visitor numbers (tracking,
the Numbers page). This replaces the WhatsApp decision above and
the "price, agent name and WhatsApp are optional" line. Old tour
files that still hold those fields load fine; the fields are
ignored and dropped on the next save. The `tour_events` table is
no longer created or used; it is left alone (database changes are
additive only).

**Why:** Lester wants a simple, light app. Agents already have
their own WhatsApp, prices and stats on their own sites.
