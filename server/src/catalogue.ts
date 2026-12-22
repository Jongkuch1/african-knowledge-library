import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import type { CatalogueAccess, CatalogueBook, CatalogueBookPage, CatalogueNews, CataloguePage } from '../../shared/types.ts';
import { query, transaction, type Db, getPool } from './db.ts';
import { ask, countryQueries, findScans, GENERAL_QUERY, PAGE, SUBJECTS, toRow, writerQuery, WRITERS } from './open-library.ts';
import { PICTURE_SQL } from './pictures.ts';
import { fold, searchSql } from './text.ts';

/** One line of content/catalogue.ndjson.gz, made by scripts/build-catalogue.ts. */
export type CatalogueRow = [
  key: string, title: string, author: string, year: number | null, cover: number | null,
  access: CatalogueAccess, african: 0 | 1, about: 0 | 1, editions: number, languages: string[], countries: string[], scan: string | null, // null: not looked up yet, '': no free copy
];

const FILE = new URL('../../content/catalogue.ndjson.gz', import.meta.url);
const VERSION = 1;
const BATCH = 1000;
export const PAGE_SIZE = 24;

const countryNames = async () =>
  new Map((await query<{ iso: string; name: string }>('SELECT iso, name FROM countries')).map((c) => [c.iso, c.name]));

/** Add rows, or bring the ones we have up to date. Returns how many books are new. Fetched books are skipped when the same title and writer is here already. */
async function insertRows(db: Db, rows: CatalogueRow[], names: Map<string, string>, fetched: boolean): Promise<number> {
  if (rows.length === 0) return 0;
  const records = rows.map(([key, title, author, year, cover, access, african, about, editions, languages, countries, scan]) => ({
    key, title, author, year, cover, access: scan === '' && access === 'read' ? 'borrow' : access, african: african === 1, about: about === 1, editions, languages, countries, scan,
    st: fold(title), sa: fold(author), sc: fold(countries.map((iso) => names.get(iso) ?? '').join(' ')),
  }));
  // Open Library keeps calling some books free after we found no free copy. Those stay as they are.
  const accessSql = "CASE WHEN coalesce(excluded.scan, c.scan) = '' AND excluded.access = 'read' THEN 'borrow' ELSE excluded.access END";
  const saved = await query<{ added: boolean }>(
    `INSERT INTO catalogue AS c (key, title, author, year, cover, access, african, about, editions, languages, countries, scan, search, added_at)
     SELECT key, title, author, year, cover, access, african, about, editions, languages, countries, scan, ${searchSql('st', 'sa', 'sc')}, CASE WHEN $2 THEN now() END
     FROM json_to_recordset($1) AS x(key text, title text, author text, year integer, cover integer, access text, african boolean, about boolean,
       editions integer, languages text[], countries text[], scan text, st text, sa text, sc text)
     WHERE NOT $2 OR NOT EXISTS (SELECT 1 FROM catalogue o WHERE lower(o.title) = lower(x.title) AND lower(o.author) = lower(x.author) AND o.key <> x.key)
     ON CONFLICT (key) DO UPDATE SET title = excluded.title, author = excluded.author, year = excluded.year, cover = excluded.cover, scan = coalesce(excluded.scan, c.scan),
       access = ${accessSql},
       african = excluded.african, about = c.about OR excluded.about, editions = excluded.editions, languages = excluded.languages,
       countries = ARRAY(SELECT DISTINCT unnest(c.countries || excluded.countries)), 
       search = CASE WHEN c.countries @> excluded.countries THEN c.search ELSE c.search || excluded.search END
     WHERE (c.title, c.author, c.year, c.cover, c.access, c.african, c.editions, c.languages)
         IS DISTINCT FROM (excluded.title, excluded.author, excluded.year, excluded.cover, ${accessSql}, excluded.african, excluded.editions, excluded.languages)
       OR c.scan IS DISTINCT FROM coalesce(excluded.scan, c.scan) OR NOT c.countries @> excluded.countries OR (excluded.about AND NOT c.about)
     RETURNING (xmax = 0) AS added`,
    [JSON.stringify(records), fetched], db,
  );
  return saved.filter((r) => r.added).length;
}

/** Load the catalogue into the database, but only when the file changed. */
export async function seedCatalogue(): Promise<boolean> {
  const file = await readFile(FILE);
  const hash = createHash('sha256').update(`${VERSION}`).update(file).digest('hex');
  const [state] = await query<{ hash: string | null }>('SELECT catalogue_hash AS hash FROM seed_state');
  if (state?.hash === hash) return false;
  const names = await countryNames();
  const text = gunzipSync(file).toString('utf8');
  await transaction(async (c) => {
    await c.query('LOCK TABLE seed_state IN EXCLUSIVE MODE');
    await c.query('DELETE FROM catalogue WHERE added_at IS NULL');
    let batch: CatalogueRow[] = [];
    for (let start = 0; start < text.length;) {
      let end = text.indexOf('\n', start);
      if (end < 0) end = text.length;
      if (end > start) {
        batch.push(JSON.parse(text.slice(start, end)) as CatalogueRow);
        if (batch.length === BATCH) {
          await insertRows(c, batch, names, false);
          batch = [];
        }
      }
      start = end + 1;
    }
    await insertRows(c, batch, names, false);
    // Books fetched before the free scans were checked. They get their Read button back when their topic comes round again.
    await c.query("UPDATE catalogue SET access = 'borrow', scan = NULL WHERE added_at IS NOT NULL AND access = 'read'");
    await c.query('UPDATE seed_state SET catalogue_hash = $1', [hash]);
  });
  await query('ANALYZE catalogue');
  return true;
}

export interface CatalogueFilter { ts?: string | null; iso?: string; access?: CatalogueAccess; language?: string; african?: boolean; added?: boolean; page?: number; size?: number }

/** Writers who share their name with someone else, so a search for the name brings the wrong books. */
const SHARED_NAMES = new Set(['Adam Small', 'Peter Abrahams']);
const TOPICS = new Map<string, { q: string; iso: string | null; about: 0 | 1 }>([
  ...Object.keys(SUBJECTS).map((iso) => [iso, { q: countryQueries(iso).about, iso, about: 1 }] as const),
  ['Africa', { q: GENERAL_QUERY, iso: null, about: 1 }],
  ...WRITERS.filter((w) => !SHARED_NAMES.has(w)).map((w) => [w, { q: writerQuery(w), iso: null, about: 0 }] as const),
]);

/** Look up the pages of free books we haven't checked, so a book only says Read when it opens. */
async function addScans(rows: CatalogueRow[], look: typeof findScans) {
  const checked = new Set((await query<{ key: string }>('SELECT key FROM catalogue WHERE key = ANY($1) AND scan IS NOT NULL', [rows.map((r) => r[0])])).map((r) => r.key));
  const free = rows.filter((r) => r[5] === 'read' && !checked.has(r[0]));
  for (let start = 0; start < free.length; start += 40) {
    const some = free.slice(start, start + 40);
    const scans = await look(some.map((r) => ({ key: r[0], title: r[1], year: r[3] })));
    for (const row of some) row[11] = scans.get(row[0]) ?? '';
  }
}

/**
 * Ask Open Library about the topic we haven't asked about for the longest time, and add what's new.
 * Each visit reads one page, newest books first, and the next visit carries on from there.
 */
export async function fetchBooks(from: typeof ask = ask, look: typeof findScans = findScans): Promise<{ topic: string; added: number }> {
  await query('INSERT INTO catalogue_topics (name) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING', [[...TOPICS.keys()]]);
  const [next] = await query<{ name: string; page: number }>(
    'SELECT name, next_page AS page FROM catalogue_topics WHERE name = ANY($1) ORDER BY checked_at NULLS FIRST, length(name), name LIMIT 1', [[...TOPICS.keys()]],
  );
  const { name, page } = next!;
  const topic = TOPICS.get(name)!;
  // Marked before asking, so a topic that fails doesn't hold up the others.
  await query('UPDATE catalogue_topics SET checked_at = now() WHERE name = $1', [name]);
  const { n, docs } = await from(topic.q, page, { sort: 'new' });
  // A search for a writer also brings people with a similar name, so only keep names on our list.
  const rows = docs.map((d) => toRow(d, topic.iso, topic.about)).filter((r) => r !== null && (topic.about === 1 || r[6] === 1)) as CatalogueRow[];
  await addScans(rows, look);
  const added = await insertRows(getPool(), [...new Map(rows.map((r) => [r[0], r])).values()], await countryNames(), true);
  await query('UPDATE catalogue_topics SET next_page = $2 WHERE name = $1', [name, page * PAGE < n ? page + 1 : 1]);
  return { topic: name, added };
}

/** African writers come first, then books about the place before books only set there, then books with a cover, then the ones printed most often. */
export async function listCatalogue(f: CatalogueFilter): Promise<CataloguePage> {
  const size = f.size ?? PAGE_SIZE;
  const page = f.page ?? 1;
  const where = `WHERE ($1::text IS NULL OR search @@ to_tsquery('english', $1)) AND ($2::text IS NULL OR countries @> ARRAY[$2])
    AND ($3::text IS NULL OR access = $3) AND ($4::text IS NULL OR $4 = ANY(languages)) AND ($5::boolean IS NULL OR african = $5) AND (NOT $6 OR added_at IS NOT NULL)`;
  const values = [f.ts ?? null, f.iso ?? null, f.access ?? null, f.language ?? null, f.african ?? null, f.added ?? false];
  const rank = f.ts ? "ts_rank(search, to_tsquery('english', $1)) * ln(editions + 2) DESC, " : '';
  const [[count], books] = await Promise.all([
    query<{ total: number }>(`SELECT count(*) AS total FROM catalogue ${where}`, values),
    query<CatalogueBook>(
      `SELECT ${COLUMNS} FROM catalogue ${where}
       ORDER BY ${f.added ? 'added_at DESC, ' : ''}african DESC, about DESC, ${rank} (cover IS NULL), editions DESC, id LIMIT $7 OFFSET $8`,
      [...values, size, (page - 1) * size],
    ),
  ]);
  const total = count!.total;
  return { total, page, pages: Math.ceil(total / size), books };
}

const COLUMNS = `key, title, author, year, ${PICTURE_SQL} AS picture, access, languages`;

export async function catalogueBook(key: string): Promise<CatalogueBookPage | null> {
  const [found] = await query<CatalogueBook & { isos: string[]; scan: string | null }>(`SELECT ${COLUMNS}, scan, countries AS isos FROM catalogue WHERE key = $1`, [key]);
  if (!found) return null;
  const { isos, ...book } = found;
  const [countries, byWriter, similar, ours] = await Promise.all([
    query<CatalogueBookPage['countries'][number]>(
      'SELECT iso, slug, name, (SELECT count(*) FROM catalogue WHERE countries @> ARRAY[c.iso::text]) AS total FROM countries c WHERE iso = ANY($1) ORDER BY name', [isos],
    ),
    query<CatalogueBook>(`SELECT ${COLUMNS} FROM catalogue WHERE author = $1 AND key <> $2 AND ($3::integer IS NULL OR year IS NULL OR abs(year - $3) < 80) ORDER BY (access = 'read') DESC, (cover IS NULL), editions DESC, id LIMIT 6`, [book.author, key, book.year]),
    isos.length === 0 ? [] : query<CatalogueBook>(
      `SELECT ${COLUMNS} FROM catalogue WHERE countries @> ARRAY[$1] AND author <> $2 AND about ORDER BY (access = 'read') DESC, african DESC, (cover IS NULL), editions DESC, id LIMIT 6`,
      [isos[0], book.author],
    ),
    query<{ slug: string }>(
      `SELECT slug FROM books b WHERE lower(title) = lower($1) AND position(lower(regexp_replace(author, '^.* ', '')) IN lower($2)) > 0
       AND EXISTS (SELECT 1 FROM book_chapters c WHERE c.book_id = b.id) LIMIT 1`, [book.title, book.author],
    ),
  ]);
  return { ...book, countries, byWriter, similar, ours: ours[0]?.slug ?? null };
}

/** Where the pages of a free book are. Asked once, then remembered. */
export async function catalogueScan(key: string, look: typeof findScans = findScans): Promise<string | null> {
  const [book] = await query<{ title: string; year: number | null; access: CatalogueAccess; scan: string | null }>('SELECT title, year, access, scan FROM catalogue WHERE key = $1', [key]);
  if (book?.access !== 'read') return null;
  if (book.scan !== null) return book.scan || null;
  const scan = (await look([{ key, title: book.title, year: book.year }])).get(key) ?? null;
  await query("UPDATE catalogue SET scan = $2, access = CASE WHEN $2 = '' THEN 'borrow' ELSE access END WHERE key = $1", [key, scan ?? '']);
  return scan;
}

export async function catalogueNews(): Promise<CatalogueNews> {
  const [row] = await query<CatalogueNews>(
    `SELECT (SELECT count(*) FROM catalogue WHERE added_at IS NOT NULL) AS added, (SELECT max(checked_at) FROM catalogue_topics) AS "checkedAt"`,
  );
  return row!;
}
