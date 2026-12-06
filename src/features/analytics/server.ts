import postgres from "postgres";
import type { EventInput } from "./events";

/**
 * Stores buyer events in Postgres. Set DATABASE_URL (Neon, Supabase
 * or any Postgres) and the table is created on first use.
 */

type Sql = ReturnType<typeof postgres>;

let client: Sql | null = null;
let ready: Promise<unknown> | null = null;

export const hasDatabase = () => Boolean(process.env.DATABASE_URL);

async function db(): Promise<Sql> {
  if (!client) {
    client = postgres(process.env.DATABASE_URL!, {
      max: 3,
      idle_timeout: 20,
      connect_timeout: 10,
      // Works behind connection poolers (Supabase, Neon).
      prepare: false,
      onnotice: () => {},
    });
  }
  const sql = client;
  ready ??= sql`
    CREATE TABLE IF NOT EXISTS tour_events (
      id bigserial PRIMARY KEY,
      at timestamptz NOT NULL DEFAULT now(),
      tour text NOT NULL,
      event text NOT NULL,
      session text NOT NULL,
      src text NOT NULL,
      data jsonb NOT NULL DEFAULT '{}'
    )`
    .then(() => sql`CREATE INDEX IF NOT EXISTS tour_events_tour_at
      ON tour_events (tour, at)`)
    .catch((error) => {
      ready = null; // try again next time
      throw error;
    });
  await ready;
  return sql;
}

export async function recordEvent(e: EventInput): Promise<void> {
  const sql = await db();
  await sql`
    INSERT INTO tour_events (tour, event, session, src, data)
    VALUES (${e.tour}, ${e.event}, ${e.session}, ${e.src}, ${sql.json(e.data)})`;
}

export type TourStats = {
  tour: string;
  visitors: number;
  opens: number;
  whatsapp: number;
  whatsappVisitors: number;
  sources: { src: string; visitors: number }[];
  rooms: { stop: string; avgSeconds: number; visits: number }[];
  details: { stop: string; hotspot: string; opens: number }[];
};

export type StatsResult = { demo: boolean; days: number; tours: TourStats[] };

const num = (v: unknown) => Number(v ?? 0);

export async function getStats(days = 30): Promise<StatsResult> {
  if (!hasDatabase()) return { demo: true, days, tours: DEMO_STATS };
  const sql = await db();
  const since = sql`at > now() - make_interval(days => ${days})`;

  const totals = await sql`
    SELECT tour,
      count(DISTINCT session) AS visitors,
      count(*) FILTER (WHERE event = 'tour_open') AS opens,
      count(*) FILTER (WHERE event = 'whatsapp_click') AS whatsapp,
      count(DISTINCT session) FILTER (WHERE event = 'whatsapp_click')
        AS whatsapp_visitors
    FROM tour_events WHERE ${since}
    GROUP BY tour ORDER BY visitors DESC`;
  const sources = await sql`
    SELECT tour, src, count(DISTINCT session) AS visitors
    FROM tour_events WHERE ${since} AND event = 'tour_open'
    GROUP BY tour, src ORDER BY visitors DESC`;
  const rooms = await sql`
    SELECT tour, data->>'stop' AS stop,
      avg((data->>'seconds')::numeric) AS avg_seconds, count(*) AS visits
    FROM tour_events
    WHERE ${since} AND event = 'stop_time'
      AND jsonb_typeof(data->'seconds') = 'number'
    GROUP BY tour, stop ORDER BY avg_seconds DESC`;
  const details = await sql`
    SELECT tour, data->>'stop' AS stop, data->>'hotspot' AS hotspot,
      count(*) AS opens
    FROM tour_events WHERE ${since} AND event = 'hotspot_open'
    GROUP BY tour, stop, hotspot ORDER BY opens DESC`;

  const tours = totals.map((t) => ({
    tour: t.tour as string,
    visitors: num(t.visitors),
    opens: num(t.opens),
    whatsapp: num(t.whatsapp),
    whatsappVisitors: num(t.whatsapp_visitors),
    sources: sources
      .filter((s) => s.tour === t.tour)
      .map((s) => ({ src: s.src as string, visitors: num(s.visitors) })),
    rooms: rooms
      .filter((r) => r.tour === t.tour && r.stop)
      .map((r) => ({
        stop: r.stop as string,
        avgSeconds: Math.round(num(r.avg_seconds)),
        visits: num(r.visits),
      })),
    details: details
      .filter((d) => d.tour === t.tour && d.hotspot)
      .slice(0, 8)
      .map((d) => ({
        stop: (d.stop as string) ?? "",
        hotspot: d.hotspot as string,
        opens: num(d.opens),
      })),
  }));
  return { demo: false, days, tours };
}

/** Shown until a database is connected, so the page isn't empty. */
const DEMO_STATS: TourStats[] = [
  {
    tour: "demo",
    visitors: 142,
    opens: 167,
    whatsapp: 11,
    whatsappVisitors: 9,
    sources: [
      { src: "whatsapp", visitors: 88 },
      { src: "tiktok", visitors: 31 },
      { src: "direct", visitors: 23 },
    ],
    rooms: [
      { stop: "kitchen", avgSeconds: 41, visits: 120 },
      { stop: "living", avgSeconds: 34, visits: 139 },
      { stop: "bedroom", avgSeconds: 22, visits: 97 },
    ],
    details: [
      { stop: "kitchen", hotspot: "tap", opens: 64 },
      { stop: "living", hotspot: "evening", opens: 51 },
      { stop: "kitchen", hotspot: "water", opens: 38 },
    ],
  },
];
