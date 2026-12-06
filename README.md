# House Tour Studio (MVP)

Make walkable, accurate house tours from **phone
photos**, then put them on any website. No 360 camera
needed.

- **Studio** (`/studio`, password): upload the phone's
  files, draw the floor plan, pin landmarks, add
  details, **preview**, publish. All in the browser.
- **Tours** (`/t/<name>`): the tour on its own page.
  A guided walk room by room, a floor plan that shows
  where you are and which way you're looking, and
  details to tap (photos, day/evening, clips, facts).
- **Embeds** (`/embed/<name>`): the same tour, made
  to sit inside an agent's website with one `<iframe>`.
- **Numbers** (`/studio/stats`): viewers, which site
  they came from, time per room, what they tapped.

Next.js 16, Photo Sphere Viewer 5 (MIT), Postgres for
tours, media and numbers, sharp for the photos.

## 1. Put it online (Vercel + Neon)

1. Import the repo on vercel.com (Root Directory:
   the repo root, Framework: Next.js).
2. **Storage → Create Database → Neon**, then:
   - **Region**: Washington, D.C. (US East,
     `iad1` / `aws-us-east-1`). That's where Vercel
     runs the server code, and every database query
     travels between the two.
   - **Auth**: off (the Studio has its own sign-in).
     **Plan**: Free.
   - **Connect a Project**: this project, with
     Production and Preview ticked. Leave "Create
     database branch for deployment" unticked.

   That sets `DATABASE_URL`.
3. **Settings → Environment Variables**: add
   `STUDIO_PASSWORD` (a long password only you know).
4. **Deployments → Redeploy** so the new settings
   apply.
5. Open `https://<your-site>/studio` and sign in.

The tables are created on first use, and the demo tour
is copied in when the database is empty.

| Variable | Needed? | What it does |
|---|---|---|
| `DATABASE_URL` | yes | Postgres for tours, media, numbers (pooled URL is fine) |
| `STUDIO_PASSWORD` | yes | turns the Studio on. Without it the Studio is off online |
| `NEXT_PUBLIC_SITE_URL` | no | a custom domain, for embed codes and link previews (otherwise Vercel's production domain) |
| `TOUR_UTC_OFFSET` | no | time zone of capture times, in hours (default `3`, Nairobi) |

## 2. Make a tour

1. **Tours → New tour.** The name becomes the link:
   `/t/<name>` and `/embed/<name>`.
2. **Media → Choose files.** Pick panoramas, photos
   and short clips straight from the phone (HEIC, JPG,
   MP4, MOV). Big files go up in 3 MB pieces, one
   file at a time, up to 80 MB each. The server makes
   the web copies, sorts them (pano, photo, clip) and
   removes GPS from every file.
3. **Floor plan.** Add rooms in metres: x and y are
   the room's top-left corner. Click walls to add
   doors. Set north from Google Maps.
4. **Spots.** Add one spot per panorama and set where
   you stood. Then **pin two or more landmarks**: click
   one on the plan, then the same thing in the photo.
   - **Accurate** (green): the landmarks agree to
     within 3°.
   - **Doesn't add up**: if the phone didn't record
     how far you turned, press **Fix sweep** (or "It
     was a full turn").
   - Add details, tick which spots connect, and press
     "Start viewers here" for the opening view.
5. **Tour info.** Title, area, summary, facts (each
   with where it came from), story order, cover image.
   Price, agent and WhatsApp are optional; leave them
   empty and they don't show.
6. **Preview.** The tour exactly as viewers will see
   it, including unsaved changes. Previews are not
   counted in the numbers.
7. **Publish.** Clear the ✕ items and press Publish.
   You get the link and the embed code.

Changes save as you go (or press Save / Ctrl+S). A
published tour updates within seconds of saving.

## 3. Put a tour on an agent's website

Publish gives you this (with your domain and name):

```html
<iframe
  src="https://<site>/embed/<name>"
  title="<tour title>"
  width="100%" height="560"
  style="border:0;border-radius:12px"
  allow="fullscreen" loading="lazy"></iframe>
```

The agent pastes it where the tour should appear
(WordPress: a "Custom HTML" block). Views from it
show in Numbers as `embed:<their site>`. To label a
link yourself, add `?src=` to it, for example
`/t/<name>?src=facebook`.

## 4. Run it on your machine (optional)

Works in GitHub Codespaces (Node 20.9+). Make a file
called `.env.local` with a database to use. Copy the
connection string from Neon (Storage → your database
→ Open in Neon → Connect). A separate Neon branch
keeps test tours out of the real site:

```bash
DATABASE_URL=postgresql://...
```

Then:

```bash
npm install
npm run dev
```

Open port 3000. While developing, the Studio doesn't
ask for a password unless `STUDIO_PASSWORD` is set.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | site + Studio on port 3000 |
| `npm run build` | production build |
| `npm run start` | run the production build |
| `npm run typecheck` | TypeScript check |
| `npm test` | geometry, media and data tests |
| `npm run demo:media` | rebuild the demo tour (Python) |
| `npm run test:py` | tests for the demo scripts |
| `npm run e2e` | browser tests against a production build |
| `npm run live-check` | check the live site at phone size |

How we build (rules, testing, definition of done): see
[CLAUDE.md](CLAUDE.md). Decisions so far: [docs/decisions.md](docs/decisions.md).

## How the accuracy works

- **Which way a photo faces** comes from landmarks:
  where something is on the plan compared with where
  it appears in the photo. Two or more landmarks also
  check each other, which gives the accuracy score.
- **The shape of a panorama** comes from the phone
  when it records one. Google's GPano data is read
  before the metadata is stripped. Otherwise the shape
  is estimated, and the landmarks catch a wrong
  estimate and suggest the fix.
- **Arrows** are placed from the plan, so they point
  at the real doors. Walking through one keeps you
  facing the same way you were facing in the real
  house.
- **Facts and details** say where they came from
  (Measured, Photographed, Agent says, Illustrative).
  **Capture times** come from the files themselves.

## Where things are

```text
Postgres tables
  tours          each tour + its media list
  media_files    web copies (/media/<id>.jpg|mp4)
  uploads,
  upload_chunks  uploads in progress
  tour_events    numbers
content/tours/demo*.json   the built-in demo
public/tours/demo/         demo web copies
scripts/                   Python demo tools
src/app/                   pages and APIs
src/features/
  db/         Postgres connection + tables
  media/      uploads, photo/video processing
  content/    tour format and storage
  geometry/   plan maths (headings, accuracy)
  tour/       the viewer (page, embed, preview)
  map/        minimap
  story/      guided story bar
  hotspots/   detail sheets
  facts/      facts and source tags
  leads/      optional WhatsApp button
  analytics/  events and numbers
  studio/     the Studio
```

## Privacy and safety

- Every photo is re-encoded without metadata, and
  video location tags are blanked, so phone locations
  never go online.
- The Studio and its APIs need the password. Without
  `STUDIO_PASSWORD` they answer "not found" online.
- The Studio can't be shown inside other sites. The
  embed page can, on purpose.

## Known limits

- Rooms are rectangles. Draw an L-shaped room as two.
- Phone panoramas have no ceiling or floor.
- Media lives in Postgres. Neon's free plan has 1 GB
  per project and 5 GB of data transfer a month:
  plenty for testing and a few dozen tours with short
  clips. Vercel caches media, so each file is read
  from the database only now and then. Move media to
  object storage when it grows.
- Neon's free plan sleeps after 5 idle minutes; the
  next visit wakes it in a few hundred milliseconds.
- iPhone clips in HEVC don't play in every browser.
  The Studio warns you. Settings → Camera → Formats →
  Most Compatible records clips that play everywhere.
- One password, one editor.
- Vercel's free Hobby plan is for non-commercial use.
  Move to Pro before charging agents.
