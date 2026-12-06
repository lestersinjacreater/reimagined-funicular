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
  on real phones, and checks what shipped.
- **Claude (you)**: the main engineer. Builds, fixes, tests, researches,
  turns Lester's rough notes into issues, and ships to production.

## Rules

- Ship to production yourself, one small change at a time: issue,
  branch, PR, CI green, squash-merge. Vercel deploys `main` at once,
  so never push to `main` directly: CI must pass before code lands.
- After each merge: wait for Vercel's deploy, run the live check
  (Actions → Live check), and look at the change on the live site at
  360 px. If production breaks, revert first and investigate after.
- Every PR has a plain-language summary, the issue it closes
  (`Closes #N`), and steps for Lester to check it on his phone. Fill
  in the PR template.
- No feature without an issue from a shoot, an agent or Lester.
- Big changes (viewer, uploads, publishing, login, database): have an
  independent reviewer agent check the work before you merge.
- One builder and one reviewer at most; never several agents on the same code.
- Ask Lester first before: anything that costs money, a heavy
  dependency, deleting or rewriting real data, or breaking existing
  tour links or embed codes. Database changes are additive only.
- No real clients' photos, addresses or phone numbers in the repo.
- Decisions go in `docs/decisions.md`; work goes in issues and PRs.
- Keep this file current when the stack, commands or rules change.

## Definition of done

- CI is green, there are no console errors, and it's live: merged,
  deployed, live check green.
- Checked at 360 px wide with a screenshot in the PR (CI posts phone
  screenshots; add any screen they miss).
- Light on mobile data: `e2e/viewer.py` fails if the demo's first
  load passes 650 kB, or 450 kB of code.

## How we work

- Lester shoots and tests at weekends and logs issues during the
  week. On Sundays he reviews what shipped and picks the next top 3.
- One chat per task. Labels: `ready` (do it alone), `needs-lester`
  (his call or a shoot), `live-check` (the daily check failed).
- Write to Lester in short, plain sentences: what he must do, what
  you need, or a quick question. Details go in the PR or issue.
- Each week Lester shares the visitor stats: tell him what buyers
  actually do. Explain code in plain language when he asks.

## Stack

Next.js 16 (App Router), React 19, TypeScript 5.9, zod 4, Photo Sphere
Viewer 5.15 on three.js, postgres.js 4 (Neon in production, via its
pooler), sharp + heic-convert for photos; Python (Pillow, pillow-heif,
Playwright) for the demo and tests. Node 26 (pinned; Vercel and CI).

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
- Set by Vercel/Neon: `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL`,
  `DATABASE_URL_UNPOOLED` (unused). Tests: see `e2e/*.py` headers.

## Where things are

```text
src/app/       routes: t/, embed/, studio/, api/, media/
src/features/  tour (viewer), story, map, hotspots,
               facts, leads (WhatsApp), analytics,
               studio (UI, sign-in), media (uploads),
               content (tour format), geometry, db
content/tours/ built-in demo (seeds empty databases)
samples/demo/  fake phone originals, used by tests
scripts/       Python demo generator; e2e/ tests
```

## The parts that bite

- Vercel caps requests and responses at 4.5 MB: uploads go in 3 MB
  pieces (80 MB a file), web copies stay under 3.8 MB, `/media`
  answers in slices of 4 MB or less (Range).
- Media lives in Postgres (`media_files`), served from `/media/<id>`:
  published tours' files are public (phones cache a year, Vercel an
  hour); others reach only a signed-in Studio (#9). Pages cache for
  an hour, refreshed on save. Uploads lose their GPS.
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

- CI (`ci.yml`): every PR and push to main, Postgres behind PgBouncer;
  phone screenshots on each PR (kept on the `ci-screenshots` branch).
- Live check (`live-check.yml`): daily 07:17 Nairobi and on demand. A
  failure opens or updates a `live-check` issue; a pass closes it.
  GitHub pauses schedules after 60 days without repo activity.
