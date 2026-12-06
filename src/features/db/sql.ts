import postgres from "postgres";

/**
 * One Postgres connection pool for the whole app (Neon, Supabase or
 * any Postgres). Set DATABASE_URL; the tables are created on first use.
 */

type Sql = ReturnType<typeof postgres>;

let client: Sql | null = null;
let ready: Promise<void> | null = null;

export const hasDatabase = () => Boolean(process.env.DATABASE_URL);

export async function db(): Promise<Sql> {
  if (!hasDatabase()) {
    throw new Error("No database connected: set DATABASE_URL.");
  }
  client ??= postgres(process.env.DATABASE_URL!, {
    max: 3,
    idle_timeout: 20,
    connect_timeout: 15,
    // Works behind connection poolers (Neon, Supabase).
    prepare: false,
    onnotice: () => {},
  });
  const sql = client;
  ready ??= migrate(sql).catch((error) => {
    ready = null; // try again next time
    throw error;
  });
  await ready;
  return sql;
}

// Any number works; it only has to be the same in every copy.
const SETUP_LOCK = 727274001;

async function migrate(sql: Sql) {
  // Vercel can start several copies at once (build workers, cold
  // starts). Two CREATE TABLE IF NOT EXISTS racing each other can
  // fail, so one copy at a time sets up the tables. The lock is
  // per transaction, which also works through Neon's pooler.
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${SETUP_LOCK}::bigint)`;
    await tx`
      CREATE TABLE IF NOT EXISTS tours (
        slug text PRIMARY KEY,
        doc jsonb NOT NULL,
        media jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`;
    await tx`
      CREATE TABLE IF NOT EXISTS media_files (
        id text PRIMARY KEY,
        tour text NOT NULL,
        content_type text NOT NULL,
        size integer NOT NULL,
        data bytea NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`;
    await tx`CREATE INDEX IF NOT EXISTS media_files_tour ON media_files (tour)`;
    // Uncompressed storage lets videos be read in slices (range requests).
    const [col] = await tx`
      SELECT attstorage FROM pg_attribute
      WHERE attrelid = 'media_files'::regclass AND attname = 'data'`;
    if (col && col.attstorage !== "e") {
      await tx`ALTER TABLE media_files ALTER COLUMN data SET STORAGE EXTERNAL`;
    }
    await tx`
      CREATE TABLE IF NOT EXISTS uploads (
        id text PRIMARY KEY,
        tour text NOT NULL,
        name text NOT NULL,
        type text NOT NULL,
        size bigint NOT NULL,
        chunks integer NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`;
    await tx`
      CREATE TABLE IF NOT EXISTS upload_chunks (
        upload_id text NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
        idx integer NOT NULL,
        data bytea NOT NULL,
        PRIMARY KEY (upload_id, idx)
      )`;
    await tx`
      CREATE TABLE IF NOT EXISTS tour_events (
        id bigserial PRIMARY KEY,
        at timestamptz NOT NULL DEFAULT now(),
        tour text NOT NULL,
        event text NOT NULL,
        session text NOT NULL,
        src text NOT NULL,
        data jsonb NOT NULL DEFAULT '{}'
      )`;
    await tx`CREATE INDEX IF NOT EXISTS tour_events_tour_at ON tour_events (tour, at)`;
  });
}
