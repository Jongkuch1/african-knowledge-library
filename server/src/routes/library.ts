import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { ACCESS, CATALOGUE_ACCESS, KINDS, REGIONS, type Book, type BookPages, type Chapter, type Country, type Entry, type EntryCard, type Home, type SearchHit, type TimelineItem } from '../../../shared/types.ts';
import { catalogueBook, catalogueNews, catalogueScan, listCatalogue } from '../catalogue.ts';
import { picturesOf } from '../pictures.ts';
import { bookPages } from '../book-text.ts';
import { query } from '../db.ts';
import { HttpError, notFound, param, parse } from '../http.ts';
import { BOOK_COLUMNS, ENTRY_COLUMNS, listBooks, listCountries, listEntries } from '../queries.ts';
import { toTsQuery } from '../text.ts';

const router = Router();
const iso = z.string().regex(/^[A-Z]{2}$/, 'Unknown country.');
const year = z.coerce.number<string>().int().min(-400000).max(2100);

/** African writers first, starting with one book for each, then folk stories. And how big the catalogue is. */
async function homeCatalogue() {
  const [african, stories, sizes] = await Promise.all([
    listCatalogue({ access: 'read', african: true, size: 12 }),
    listCatalogue({ access: 'read', ts: toTsQuery('folk stories'), size: 12 }),
    query<{ total: number; readable: number }>("SELECT (SELECT count(*) FROM catalogue) AS total, (SELECT count(*) FROM catalogue WHERE access = 'read') AS readable"),
  ]);
  const first = african.books.filter((b, i, all) => all.findIndex((o) => o.author === b.author) === i);
  return { books: [...new Set([...first, ...african.books, ...stories.books])].slice(0, 12), ...sizes[0]! };
}

// Counting the whole catalogue is slow on a small database, so the home page keeps the answer and renews it in the background.
const KEEP_MS = 10 * 60_000;
let kept: { at: number; answer: Awaited<ReturnType<typeof homeCatalogue>> } | null = null;
let renewing: Promise<Awaited<ReturnType<typeof homeCatalogue>>> | null = null;
async function keptHomeCatalogue() {
  if (!kept || Date.now() - kept.at > KEEP_MS) {
    renewing ??= homeCatalogue().then((answer) => {
      // While the catalogue is still loading there's nothing worth keeping.
      if (answer.total > 0) kept = { at: Date.now(), answer };
      return answer;
    }).finally(() => { renewing = null; });
    if (!kept) return renewing;
    renewing.catch((error: unknown) => console.error('The home page books could not be renewed', error));
  }
  return kept.answer;
}

router.get('/home', async (_req, res) => {
  const [countries, catalogue, kingdoms, today, counts] = await Promise.all([
    listCountries(),
    keptHomeCatalogue(),
    listEntries({ kind: 'state' }),
    // One person, one kingdom and one practice, different ones every day.
    query<EntryCard>(
      `SELECT DISTINCT ON (e.kind) ${ENTRY_COLUMNS} FROM entries e WHERE e.status = 'published' AND e.kind IN ('person', 'state', 'knowledge')
       ORDER BY e.kind, md5(e.slug || current_date::text)`,
    ),
    query<Omit<Home['counts'], 'readable'>>(`SELECT (SELECT count(*) FROM countries) AS countries, (SELECT count(*) FROM books) AS books,
      (SELECT count(*) FROM entries WHERE status = 'published') AS entries, (SELECT count(*) FROM country_events) AS events`),
  ]);
  const { books, total, readable } = catalogue;
  res.json({ countries, books, kingdoms, today, counts: { ...counts[0]!, books: counts[0]!.books + total, readable } } satisfies Home);
});

router.get('/countries', async (_req, res) => {
  res.json(await listCountries());
});

router.get('/countries/:slug', async (req, res) => {
  const [row] = await query<Omit<Country, 'events' | 'entries' | 'books' | 'sources' | 'items' | 'catalogue'>>(
    `SELECT iso, slug, name, official_name AS "officialName", region, capital, area_km2 AS "areaKm2", population, population_note AS "populationNote",
       languages, currency, independence_date AS "independenceDate", independence_from AS "independenceFrom", summary, sections, facts, heritage
     FROM countries WHERE slug = $1`,
    [param(req, 'slug')],
  );
  if (!row) throw notFound('country');
  const [events, entries, books, sources, catalogue] = await Promise.all([
    query<Country['events'][number]>('SELECT year, title, body AS text FROM country_events WHERE iso = $1 ORDER BY year, id', [row.iso]),
    listEntries({ iso: row.iso }),
    listBooks({ iso: row.iso }),
    query<Country['sources'][number]>('SELECT title, publisher, url FROM sources WHERE iso = $1 ORDER BY id', [row.iso]),
    listCatalogue({ iso: row.iso, size: 72 }),
  ]);
  res.json({ ...row, events, entries, books, sources, catalogue, items: events.length + entries.length + books.length } satisfies Country);
});

router.get('/entries', async (req, res) => {
  const filter = parse(z.object({ kind: z.enum(KINDS).optional(), country: iso.optional(), region: z.enum(REGIONS).optional() }), req.query);
  res.json(await listEntries({ kind: filter.kind, iso: filter.country, region: filter.region }));
});

router.get('/entries/:slug', async (req, res) => {
  const [entry] = await query<Omit<Entry, 'sources'>>(
    `SELECT e.id, ${ENTRY_COLUMNS}, e.body, e.custodians, u.name AS contributor
     FROM entries e LEFT JOIN users u ON u.id = e.submitted_by WHERE e.slug = $1 AND e.status = 'published'`,
    [param(req, 'slug')],
  );
  if (!entry) throw notFound('entry');
  const sources = await query<Entry['sources'][number]>('SELECT title, publisher, url FROM sources WHERE entry_id = $1 ORDER BY id', [entry.id]);
  res.json({ ...entry, sources } satisfies Entry);
});

router.get('/timeline', async (req, res) => {
  const f = parse(z.object({ from: year.optional(), to: year.optional(), region: z.enum(REGIONS).optional() }), req.query);
  const items = await query<TimelineItem>(
    `SELECT * FROM (
       SELECT ev.year, NULL::integer AS "endYear", ev.title, ev.body AS text, '/countries/' || c.slug AS href, c.name AS place, c.region
       FROM country_events ev JOIN countries c ON c.iso = ev.iso
       WHERE $3::text IS NULL OR c.region = $3
       UNION ALL
       SELECT e.start_year, e.end_year, e.title, e.summary, '/entries/' || e.slug,
         CASE e.kind WHEN 'state' THEN 'Kingdom or empire' ELSE 'Across Africa' END, NULL
       FROM entries e
       WHERE e.status = 'published' AND e.kind IN ('history', 'state') AND e.start_year IS NOT NULL
         AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM entry_countries l JOIN countries c ON c.iso = l.iso WHERE l.entry_id = e.id AND c.region = $3))
     ) t
     WHERE ($1::integer IS NULL OR year >= $1) AND ($2::integer IS NULL OR year <= $2)
     ORDER BY year, title`,
    [f.from ?? null, f.to ?? null, f.region ?? null],
  );
  res.json(items);
});

router.get('/books', async (req, res) => {
  const f = parse(z.object({
    country: iso.optional(), topic: z.string().max(40).optional(), access: z.enum(ACCESS).optional(), origin: z.enum(['African', 'Diaspora']).optional(),
  }), req.query);
  res.json(await listBooks({ iso: f.country, topic: f.topic, access: f.access, origin: f.origin }));
});

router.get('/catalogue', async (req, res) => {
  const f = parse(z.object({
    q: z.string().max(200, 'Use a shorter search.').default(''), country: iso.optional(), access: z.enum(CATALOGUE_ACCESS).optional(),
    language: z.string().regex(/^[a-z]{3}$/, 'Unknown language.').optional(), writer: z.literal('african').optional(), added: z.literal('new').optional(),
    page: z.coerce.number<string>().int().min(1).max(5000).default(1),
  }), req.query);
  const ts = toTsQuery(f.q);
  if (f.q.trim() && !ts) throw new HttpError(400, 'Type a word to search for.');
  res.json(await listCatalogue({ ts, iso: f.country, access: f.access, language: f.language, african: f.writer ? true : undefined, added: f.added !== undefined, page: f.page }));
});

router.get('/catalogue/news', async (_req, res) => {
  res.json(await catalogueNews());
});

const catalogueKey = z.string().regex(/^OL\d+[WM]$/, 'Unknown book.');

router.get('/catalogue/pictures', async (req, res) => {
  const { keys } = parse(z.object({ keys: z.string().max(400).transform((k) => k.split(',')).pipe(z.array(catalogueKey).max(24)) }), req.query);
  res.json(await picturesOf(keys));
});

router.get('/catalogue/:key', async (req, res) => {
  const book = await catalogueBook(parse(catalogueKey, req.params.key));
  if (!book) throw new HttpError(404, 'This book is not in the library.');
  res.json(book);
});

/** Without a page number the book opens where its words begin. */
async function sendPages(req: Request, res: Response, scan: string, book: { title: string; author: string }) {
  const { from } = parse(z.object({ from: z.coerce.number<string>().int().min(1).max(20_000).optional() }), req.query);
  res.json({ title: book.title, author: book.author, ...(await bookPages(scan, from)) } satisfies BookPages);
}

router.get('/catalogue/:key/pages', async (req, res) => {
  const key = parse(catalogueKey, req.params.key);
  const scan = await catalogueScan(key);
  if (!scan) throw new HttpError(404, "We looked, but there's no free copy of this book that we can open here.");
  const [book] = await query<{ title: string; author: string }>('SELECT title, author FROM catalogue WHERE key = $1', [key]);
  await sendPages(req, res, scan, book!);
});

router.get('/books/:slug/pages', async (req, res) => {
  const [book] = await query<{ title: string; author: string; url: string }>('SELECT title, author, url FROM books WHERE slug = $1', [param(req, 'slug')]);
  const scan = /^https:\/\/archive\.org\/details\/([\w.-]+)$/.exec(book?.url ?? '')?.[1];
  if (!book || !scan) throw notFound('book');
  await sendPages(req, res, scan, book);
});

router.get('/books/:slug', async (req, res) => {
  const [book] = await query<Omit<Book, 'contents'>>(`SELECT b.id, ${BOOK_COLUMNS}, b.url, b.context FROM books b WHERE b.slug = $1`, [param(req, 'slug')]);
  if (!book) throw notFound('book');
  const contents = await query<Book['contents'][number]>('SELECT position, title FROM book_chapters WHERE book_id = $1 ORDER BY position', [book.id]);
  res.json({ ...book, contents } satisfies Book);
});

router.get('/books/:slug/chapters/:position', async (req, res) => {
  const position = Number(param(req, 'position'));
  if (!Number.isInteger(position) || position < 1 || position > 10000) throw notFound('chapter');
  const [chapter] = await query<Chapter>(
    `SELECT ch.position, ch.title, ch.body, (SELECT count(*) FROM book_chapters x WHERE x.book_id = b.id) AS total,
       json_build_object('slug', b.slug, 'title', b.title, 'author', b.author) AS book
     FROM book_chapters ch JOIN books b ON b.id = ch.book_id WHERE b.slug = $1 AND ch.position = $2`,
    [param(req, 'slug'), position],
  );
  if (!chapter) throw notFound('chapter');
  res.json(chapter);
});

router.get('/search', async (req, res) => {
  const { q } = parse(z.object({ q: z.string().max(200, 'Use a shorter search.').default('') }), req.query);
  const ts = toTsQuery(q);
  if (!ts) throw new HttpError(400, 'Type a word to search for.');
  const hits = await query<SearchHit>(
    `WITH q AS (SELECT to_tsquery('english', $1) AS q)
     SELECT type, title, text, href FROM (
       SELECT 'country' AS type, name AS title, summary AS text, '/countries/' || slug AS href, ts_rank(search, q) * 2 AS rank FROM countries, q WHERE search @@ q
       UNION ALL
       SELECT kind, title, summary, '/entries/' || slug, ts_rank(search, q) * 1.5 FROM entries, q WHERE status = 'published' AND search @@ q
       UNION ALL
       SELECT 'book', title || ', ' || author, description, '/books/' || slug, ts_rank(search, q) * 1.2 FROM books, q WHERE search @@ q
       UNION ALL
       SELECT 'event', ev.year_label || ': ' || ev.title || ' (' || c.name || ')', ev.body, '/countries/' || c.slug, ts_rank(ev.search, q)
       FROM (SELECT *, CASE WHEN year < 0 THEN -year || ' BC' ELSE year::text END AS year_label FROM country_events) ev JOIN countries c ON c.iso = ev.iso, q WHERE ev.search @@ q
     ) hits ORDER BY rank DESC, title LIMIT 60`,
    [ts],
  );
  res.json(hits);
});

export default router;
