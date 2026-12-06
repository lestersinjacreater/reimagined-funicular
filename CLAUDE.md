# House Tour Studio

Read this first. With `docs/decisions.md` and the GitHub issues, it's
everything a new session needs: chat history isn't the record.

## What it is

Walkable house tours for Kenyan estate agents. A house is shot on a
phone for now (an Insta360 later), built into a tour in the Studio,
and shared as a link (`/t/<name>`) or embedded on the agent's website
(`/embed/<name>`). Agents post the house on social media and send
buyers to the tour. A guided walk with a floor plan, not heavy 3D.

- **Agents** are the customers.
- **Buyers** are the viewers: mostly on phones, often on mobile data.
  Build for a 360 px screen and a slow connection first.

Live: https://reimagined-funicular-dun.vercel.app (Vercel; Neon after #1).

## Roles

- **Lester**: sets priorities, shoots houses, talks to agents, tests
  on real phones, merges PRs.
- **Claude (you)**: builds, fixes, tests, researches, and turns
  Lester's rough notes into issues. You never merge.

## Rules

- Never push to `main`. One issue, one branch, one small PR.
- Every PR has a plain-language summary, the issue it closes
  (`Closes #N`), and steps to check it on Lester's phone with the
  Vercel preview link. Fill in the PR template.
- No feature without an issue from a shoot, an agent or Lester.
- Big changes (viewer, uploads, publishing, login, database): have an
  independent reviewer agent check the work before you open the PR.
- One builder and one reviewer at most; never several agents on the same code.
- Ask Lester before adding a heavy dependency or anything that costs money.
- No real clients' photos, addresses or phone numbers in the repo.
- Decisions go in `docs/decisions.md` (date, decision, why); work
  goes in issues and PRs.
- Keep this file current when the stack, commands or rules change.

## Definition of done

- CI is green, and there are no console errors.
- Checked at phone size (360 px wide) with a screenshot in the PR. CI
  comments phone screenshots on every PR; add your own for any screen
  they don't show.
- Light on mobile data: `e2e/viewer.py` fails if the demo's first
  load passes 650 kB, or 450 kB of code.

## How we work

- Lester shoots and tests at weekends and logs issues during the
  week. On Sundays he reviews, merges and picks next week's top 3.
- One chat per task. Labels: `ready` (clear enough to do alone),
  `needs-lester` (his decision or a shoot), `live-check` (daily check).
- Each week Lester shares the visitor stats (rooms viewed, time
  spent, WhatsApp taps): tell him what buyers actually do. When he
  asks, explain any part of the code in plain language.

## Stack

Next.js 16 (App Router), React 19, TypeScript 5.9, zod 4. Photo Sphere
Viewer 5.15 on three.js. Postgres via postgres.js 4 (Neon in production,
through its pooler). sharp + heic-convert for photos. Python (Pillow,
pillow-heif, Playwright) for the demo and browser tests. Vercel hosting;
Node >= 20.9 (Vercel and CI: Node 26; Python 3.13).

## Commands

```bash
npm install
pip install -r scripts/requirements.txt \
  -r e2e/requirements.txt
npm run dev          # site + Studio on :3000
npm run typecheck
npm test             # unit tests (+ test:py)
npm run build        # then npm run start
npm run e2e          # browser tests, see Testing
npm run live-check   # check the live site
npm run demo:media   # rebuild the demo (ffmpeg)
```

## Environment variables (names only)

- `DATABASE_URL`: Postgres. Without it: the built-in demo, read-only.
- `STUDIO_PASSWORD`: turns the Studio on (unset: off in production,
  open in `npm run dev`).
- Optional: `NEXT_PUBLIC_SITE_URL` (custom domain for embeds and link
  previews), `TOUR_UTC_OFFSET` (default 3), `NEXT_PUBLIC_TRACK_URL`.
- From Vercel and Neon: `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL`,
  `DATABASE_URL_UNPOOLED` (unused). Tests: `BASE`, `E2E_DB`,
  `CHROME_PATH`, `LIVE_URL`, `RACE_SERVER`.

## Where things are

```text
src/app/        routes: t/, embed/, studio/,
                api/studio/, api/track, media/
src/features/   tour (viewer), story, map,
                hotspots, facts, leads (WhatsApp),
                analytics, studio (UI, sign-in),
                media (uploads, processing),
                content (tour format, storage),
                geometry (plan maths), db
content/tours/  built-in demo (seeds empty DBs)
samples/demo/   fake phone originals (tests)
scripts/        Python demo generator
e2e/            browser tests, live check
```

## The parts that bite

- Vercel caps requests and responses at 4.5 MB: uploads go in 3 MB
  pieces (80 MB a file), web copies stay under 3.8 MB, `/media`
  answers in slices of 4 MB or less (Range).
- Media lives in Postgres (`media_files`), served from
  `/media/<id>.jpg|mp4` with immutable caching. Every upload loses
  its GPS (photos re-encoded, video location boxes blanked).
- Public pages are cached for an hour and refreshed on save.
- Sign-in (signed cookie, 30 days) must be checked in every Studio
  page and API route: a layout check alone still sends the page's
  data (issue #5).
- Production reaches Postgres through a transaction-mode pooler: no
  prepared statements, session locks or `SET`. Tables are created
  on first use, one copy at a time (`pg_advisory_xact_lock`).
- Plan maths: metres, x right, y down; bearing = atan2(dx, -dy); a
  thing at bearing B shows in a photo at yaw B - heading.
- PR previews share the live database until previews get their own
  (see PR #6): don't touch real tours from a preview link.

## Testing

Unit tests sit next to the code (`*.test.ts`). Browser tests in `e2e/`
(Python Playwright, Google Chrome): `viewer.py` (phone-size tour, embed,
link previews, data budget), `studio.py` (the whole Studio flow),
`setup_race.sh` (12 copies at once). Run like CI, on a throwaway DB:

```bash
npm run build
DATABASE_URL=postgresql://... npm run e2e
```

- CI (`.github/workflows/ci.yml`): every PR and push to main, Postgres
  behind PgBouncer; phone screenshots go to the `ci-screenshots`
  branch and a PR comment.
- Live check (`live-check.yml`): daily at 07:17 Nairobi time and on
  demand. Failures open or update a `live-check` issue; a pass closes
  it. GitHub pauses schedules after 60 days without repo activity.
