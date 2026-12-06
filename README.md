# House Tour Studio (MVP)

Walkable, accurate house tours from **phone photos**.
No 360 camera needed.

- **Buyer site**: one link per property
  (`/t/<name>`). A guided walk room by room, a floor
  plan that shows where you are and which way you're
  looking, details to tap (photos, day/evening, clips,
  facts), and a WhatsApp button that says which room
  the buyer is asking about.
- **Studio** (`/studio`, private): turn phone files
  into a tour. Import, draw the plan, pin landmarks,
  add details, publish.
- **Numbers** (`/studio/stats`): visitors, where they
  came from, time per room, what they tapped, WhatsApp
  taps.

Next.js 16 + Photo Sphere Viewer 5 (MIT), Postgres for
the numbers, Python + Pillow for the photos.

## 1. Run it

Works in GitHub Codespaces (Node 20.9+, Python 3).

```bash
npm install
pip install -r scripts/requirements.txt
npm run dev
```

Open port 3000, then try:

| Page | What it is |
|---|---|
| `/` | the public list of tours |
| `/t/demo` | the demo tour |
| `/studio` | the Studio |
| `/studio/stats` | the numbers |

Short video clips also need ffmpeg:

```bash
sudo apt-get update
sudo apt-get install -y ffmpeg
```

## 2. Make a tour in the Studio

1. **Tours → New tour.** The link name becomes
   `/t/<name>`.
2. **Media.** Drop the phone's files in (or copy them
   to `raw/<name>/` and press Import). HEIC is fine.
   Panoramas, photos and clips are sorted
   automatically, and GPS is removed from every web
   copy. The originals stay in `raw/`, which git
   ignores.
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
     "Start buyers here" for the opening view.
5. **Tour info.** Price, the agent's WhatsApp, facts
   (each with where it came from), story order, cover
   image.
6. **Publish.** Clear the ✕ items, press Publish, then
   Save.

Save any time with the Save button or Ctrl+S.

## 3. Put it online

Any Next.js host works. With Vercel:

1. Push the project to a GitHub repo.
2. Import the repo on vercel.com.
3. Add these environment variables:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | your site, e.g. `https://tours.example.com` (for link previews) |
| `DATABASE_URL` | a Postgres connection string (Neon or Supabase; use their pooled URL) |

The events table is created on first use. Without
`DATABASE_URL` the site still works; it just doesn't
store numbers.

After editing tours in the Studio:

```bash
git add content public
git commit -m "Update tours"
git push
```

To see live numbers in your Studio, put the same
`DATABASE_URL` in a `.env.local` file in the project.
That file is git-ignored.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | site + Studio on port 3000 |
| `npm run build` | production build |
| `npm run start` | run the production build |
| `npm run typecheck` | TypeScript check |
| `npm test` | geometry and data tests |
| `npm run test:py` | importer tests |
| `npm run import -- <name>` | import `raw/<name>/` without the Studio |
| `npm run demo:media` | rebuild the demo tour |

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
content/tours/<name>.json        the tour (Studio)
content/tours/<name>.media.json  imported media
public/tours/<name>/             web copies
raw/<name>/                      phone originals
scripts/import_media.py          the importer
scripts/make_demo.py             builds the demo
samples/demo/                    demo "phone" files
src/app/                         pages and APIs
src/features/
  content/    file format and loading
  geometry/   plan maths (headings, accuracy)
  tour/       buyer viewer
  map/        minimap
  story/      guided story bar
  hotspots/   detail sheets
  facts/      price, facts, source tags
  leads/      WhatsApp button
  analytics/  events and numbers
  studio/     the Studio
```

## Privacy

- Every web copy is re-encoded without metadata, so
  phone locations never go online. That includes video
  location tags.
- `raw/` (the originals) and `.env.local` are
  git-ignored.
- The Studio only runs with `npm run dev`. On the
  deployed site, every Studio page and API answers
  "not found".

## Known limits

- Rooms are rectangles. Draw an L-shaped room as two.
- Phone panoramas have no ceiling or floor.
- Media lives in the repo. That's fine for dozens of
  tours; move it to object storage later.
- One editor (you), no logins. Agents get links.
- The demo has no WhatsApp number on purpose.
