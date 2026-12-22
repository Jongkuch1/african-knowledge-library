import pg from 'pg';
import { readFile } from 'node:fs/promises';

pg.types.setTypeParser(20, Number); // bigint ids and counts stay far below 2^53
pg.types.setTypeParser(1082, (v) => v); // keep DATE as 'YYYY-MM-DD'

let pool: pg.Pool | undefined;

/** Optional: keep the tables in their own schema, so several apps can share one database. */
function schemaName(): string | undefined {
  const schema = process.env.DB_SCHEMA;
  if (schema && !/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('DB_SCHEMA must be a simple lowercase name');
  return schema;
}

export function getPool(): pg.Pool {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. See .env.example.');
    const schema = schemaName();
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'true' ? true : undefined,
      options: schema ? `-c search_path=${schema}` : undefined,
      max: 5,
    });
    pool.on('error', (err) => console.error('Idle database connection failed', err));
  }
  return pool;
}

export type Db = pg.Pool | pg.PoolClient;

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params?: unknown[], db: Db = getPool()): Promise<T[]> {
  return (await db.query<T>(text, params)).rows;
}

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function migrate(): Promise<void> {
  const schema = schemaName();
  if (schema) await getPool().query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  await getPool().query(await readFile(new URL('../schema.sql', import.meta.url), 'utf8'));
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
