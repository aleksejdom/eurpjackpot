import "server-only";
import { getPool } from "./pool";
import type { DrawRecord } from "./draw-sources";
export type Draw = { date: string; date_de: string; main_numbers: number[]; euro_numbers: number[] };
type DBRow = { date: string; main_numbers: number[]; euro_numbers: number[] };
let init: Promise<void> | undefined;
async function ready() {
  if (!init) {
    init = (async () => {
      await getPool().query(`CREATE TABLE IF NOT EXISTS eurojackpot_draws (
          date DATE PRIMARY KEY,
          main_numbers INTEGER[] NOT NULL,
          euro_numbers INTEGER[] NOT NULL,
          source TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS eurojackpot_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );`);
    })().catch(error => { init = undefined; throw error; });
  }
  await init;
}
function rowToDraw(row: DBRow): Draw {
  const date = row.date;
  return {
    date, date_de: date.slice(8,10)+"."+date.slice(5,7)+"."+date.slice(0,4),
    main_numbers: row.main_numbers, euro_numbers: row.euro_numbers
  };
}
export async function getAllDraws(): Promise<Draw[]> {
  await ready();
  const result = await getPool().query<DBRow>("SELECT to_char(date, 'YYYY-MM-DD') AS date, main_numbers, euro_numbers FROM eurojackpot_draws ORDER BY date DESC");
  return result.rows.map(rowToDraw);
}
export async function getLatestDrawDate():Promise<string|null>{
 await ready();
 const result=await getPool().query<{date:string}>("SELECT to_char(max(date), 'YYYY-MM-DD') AS date FROM eurojackpot_draws");
 return result.rows[0]?.date??null;
}
export async function getMeta(key: string): Promise<string | null> {
  await ready();
  const result = await getPool().query<{value:string}>("SELECT value FROM eurojackpot_meta WHERE key = $1", [key]);
  return result.rows[0]?.value ?? null;
}
/** Store all draws in one statement; returns how many rows were new or changed. */
export async function saveDraws(draws: DrawRecord[], timestamp: string, source: string): Promise<number> {
  await ready();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO eurojackpot_draws AS old (date, main_numbers, euro_numbers, source)
       SELECT date, main_numbers, euro_numbers, $2
       FROM jsonb_to_recordset($1::jsonb) AS x(date DATE, main_numbers INTEGER[], euro_numbers INTEGER[])
       ON CONFLICT (date) DO UPDATE SET
       main_numbers=EXCLUDED.main_numbers,
       euro_numbers=EXCLUDED.euro_numbers,
       source=EXCLUDED.source,
       updated_at=now()
       WHERE (old.main_numbers, old.euro_numbers) IS DISTINCT FROM (EXCLUDED.main_numbers, EXCLUDED.euro_numbers)`,
      [JSON.stringify(draws), source]
    );
    await client.query(
      `INSERT INTO eurojackpot_meta (key,value) VALUES ('last_sync',$1),('last_source',$2)
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [timestamp, source]
    );
    await client.query("COMMIT");
    return result.rowCount ?? 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
