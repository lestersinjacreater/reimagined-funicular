// One copy of the app starting up: runs the database setup once.
// Used by e2e/setup_race.sh, which starts many of these at once.
import { db } from "../src/features/db/sql";

const startAt = Number(process.env.START_AT ?? 0);

setTimeout(async () => {
  try {
    const sql = await db();
    console.log("ok");
    await sql.end();
  } catch (error) {
    console.log("FAIL", (error as Error).message);
    process.exitCode = 1;
  }
}, Math.max(0, startAt - Date.now()));
