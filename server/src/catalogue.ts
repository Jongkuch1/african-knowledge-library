import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import type { CatalogueAccess, CatalogueBook, CataloguePage } from '../../shared/types.ts';
import { query, transaction } from './db.ts';
import { fold, searchSql } from './text.ts';

/** One line of content/catalogue.ndjson.gz, made by scripts/build-catalogue.ts. */
export type CatalogueRow = [
  key: string, title: string, author: string, year: number | null, cover: number | null,
  access: CatalogueAccess, african: 0 | 1, about: 0 | 1, editions: number, languages: string[], countries: string[],
];

const FILE = new URL('../../content/catalogue.ndjson.gz', import.meta.url);
const VERSION = 1;
const BATCH = 1000;
export const PAGE_SIZE = 24;

/** Load the catalogue into the database, but only when the file changed. */
export async function seedCatalogue(): Promise<boolean> {
  const file = await readFile(FILE);
  const hash = createHash('sha256').update(`${VERSION}`).update(file).digest('hex');
  const [state] = await query<{ hash: string | null }>('SELECT catalogue_hash AS hash FROM seed_state');
  if (state?.hash === hash) return false;
  const names = new Map((await query<{ iso: string; name: string }>('SELECT iso, name FROM countries')).map((c) => [c.iso, c.name]));
  const text = gunzipSync(file).toString('utf8');
  await transaction(async (c) => {
    await c.query('LOCK TABLE seed_state IN EXCLUSIVE MODE');
    await c.query('DELETE FROM catalogue');
    let batch: unknown[] = [];
    const flush = async () => {
      if (batch.length === 0) return;
      await c.query(
        `INSERT INTO catalogue (key, title, author, year, cover, access, african, about, editions, languages, countries, search)
         SELECT key, title, author, year, cover, access, african, about, editions, languages, countries, ${searchSql('st', 'sa', 'sc')}
         FROM json_to_recordset($1) AS x(key text, title text, author text, year integer, cover integer, access text, african boolean, about boolean,
           editions integer, languages text[], countries text[], st text, sa text, sc text)`,
        [JSON.stringify(batch)],
      );
      batch = [];
    };
    for (let start = 0; start < text.length;) {
      let end = text.indexOf('\n', start);
      if (end < 0) end = text.length;
      if (end > start) {
        const [key, title, author, year, cover, access, african, about, editions, languages, countries] = JSON.parse(text.slice(start, end)) as CatalogueRow;
        batch.push({
          key, title, author, year, cover, access, african: african === 1, about: about === 1, editions, languages, countries,
          st: fold(title), sa: fold(author), sc: fold(countries.map((iso) => names.get(iso) ?? '').join(' ')),
        });
        if (batch.length === BATCH) await flush();
      }
      start = end + 1;
    }
    await flush();
    await c.query('UPDATE seed_state SET catalogue_hash = $1', [hash]);
  });
  await query('ANALYZE catalogue');
  return true;
}

export interface CatalogueFilter { ts?: string | null; iso?: string; access?: CatalogueAccess; language?: string; african?: boolean; page?: number; size?: number }

/** African writers come first, then books about the place before books only set there, then books with a cover, then the ones printed most often. */
export async function listCatalogue(f: CatalogueFilter): Promise<CataloguePage> {
  const size = f.size ?? PAGE_SIZE;
  const page = f.page ?? 1;
  const where = `WHERE ($1::text IS NULL OR search @@ to_tsquery('english', $1)) AND ($2::text IS NULL OR countries @> ARRAY[$2])
    AND ($3::text IS NULL OR access = $3) AND ($4::text IS NULL OR $4 = ANY(languages)) AND ($5::boolean IS NULL OR african = $5)`;
  const values = [f.ts ?? null, f.iso ?? null, f.access ?? null, f.language ?? null, f.african ?? null];
  const rank = f.ts ? "ts_rank(search, to_tsquery('english', $1)) DESC, " : '';
  const [[count], books] = await Promise.all([
    query<{ total: number }>(`SELECT count(*) AS total FROM catalogue ${where}`, values),
    query<CatalogueBook>(
      `SELECT key, title, author, year, cover, access, languages FROM catalogue ${where}
       ORDER BY ${rank}african DESC, about DESC, (cover IS NULL), editions DESC, id LIMIT $6 OFFSET $7`,
      [...values, size, (page - 1) * size],
    ),
  ]);
  const total = count!.total;
  return { total, page, pages: Math.ceil(total / size), books };
}
