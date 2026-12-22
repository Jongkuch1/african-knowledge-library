import { createHash } from 'node:crypto';
import type pg from 'pg';
import { loadContent, type Content } from './content.ts';
import { query, transaction } from './db.ts';
import { fold, searchSql } from './text.ts';

/** Bump when the way content is stored changes, so existing databases are seeded again. */
const SEED_VERSION = 2;

async function linkCountries(c: pg.PoolClient, table: 'entry_countries' | 'book_countries', id: number, isos: string[]) {
  const column = table === 'entry_countries' ? 'entry_id' : 'book_id';
  await c.query(`DELETE FROM ${table} WHERE ${column} = $1`, [id]);
  await c.query(`INSERT INTO ${table} (${column}, iso) SELECT $1, unnest($2::text[])`, [id, isos]);
}

async function write(c: pg.PoolClient, content: Content): Promise<void> {
  for (const x of content.countries) {
    await c.query(
      `INSERT INTO countries (iso, slug, name, official_name, region, capital, area_km2, population, population_note, languages, currency,
         independence_date, independence_from, summary, sections, facts, heritage, search)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17, ${searchSql('$18', '$19', '$20')})
       ON CONFLICT (iso) DO UPDATE SET slug = excluded.slug, name = excluded.name, official_name = excluded.official_name, region = excluded.region,
         capital = excluded.capital, area_km2 = excluded.area_km2, population = excluded.population, population_note = excluded.population_note,
         languages = excluded.languages, currency = excluded.currency, independence_date = excluded.independence_date,
         independence_from = excluded.independence_from, summary = excluded.summary, sections = excluded.sections, facts = excluded.facts,
         heritage = excluded.heritage, search = excluded.search`,
      [x.iso, x.slug, x.name, x.officialName, x.region, x.capital, x.areaKm2, x.population, x.populationNote, x.languages, x.currency,
        x.independenceDate, x.independenceFrom, x.summary,
        JSON.stringify(x.sections), JSON.stringify(x.facts), JSON.stringify(x.heritage), fold(`${x.name} ${x.officialName}`), fold(`${x.capital} ${x.region}`), fold([x.summary, x.languages, ...x.sections.flatMap((s) => [s.heading, s.text]), ...x.heritage.sites.map((s) => s.name)].join(' '))],
    );
    await c.query('DELETE FROM country_events WHERE iso = $1', [x.iso]);
    for (const e of x.events) {
      await c.query(
        `INSERT INTO country_events (iso, year, title, body, search) VALUES ($1,$2,$3,$4, ${searchSql('$5', '$6', '$7')})`,
        [x.iso, e.year, e.title, e.text, fold(e.title), fold(x.name), fold(e.text)],
      );
    }
    await c.query('DELETE FROM sources WHERE iso = $1', [x.iso]);
    for (const s of x.sources) await c.query('INSERT INTO sources (iso, title, publisher, url) VALUES ($1,$2,$3,$4)', [x.iso, s.title, s.publisher, s.url]);
  }

  // Entries dropped from the files leave the library. Community contributions are never touched.
  await c.query(`DELETE FROM entries WHERE origin = 'library' AND slug <> ALL($1)`, [content.entries.map((e) => e.slug)]);
  for (const e of content.entries) {
    // An entry hidden by an admin stays hidden, so status is not updated here.
    const { rows } = await c.query<{ id: number }>(
      `INSERT INTO entries (slug, kind, title, start_year, end_year, summary, body, community, custodians, origin, status, search)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'library','published', ${searchSql('$10', '$11', '$12')})
       ON CONFLICT (slug) DO UPDATE SET kind = excluded.kind, title = excluded.title, start_year = excluded.start_year, end_year = excluded.end_year,
         summary = excluded.summary, body = excluded.body, community = excluded.community, custodians = excluded.custodians, search = excluded.search
       RETURNING id`,
      [e.slug, e.kind, e.title, e.startYear, e.endYear, e.summary, e.body, e.community, e.custodians, fold(e.title), fold(`${e.summary} ${e.community ?? ''}`), fold(e.body)],
    );
    const id = rows[0]!.id;
    await linkCountries(c, 'entry_countries', id, e.countries);
    await c.query('DELETE FROM sources WHERE entry_id = $1', [id]);
    for (const s of e.sources) await c.query('INSERT INTO sources (entry_id, title, publisher, url) VALUES ($1,$2,$3,$4)', [id, s.title, s.publisher, s.url]);
  }

  await c.query('DELETE FROM books WHERE slug <> ALL($1)', [content.books.map((b) => b.slug)]);
  const texts = new Map(content.texts.map((t) => [t.slug, t]));
  for (const b of content.books) {
    const { rows } = await c.query<{ id: number }>(
      `INSERT INTO books (slug, title, author, author_origin, year, language, access, topics, description, context, url, cover, search)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, ${searchSql('$13', '$14', '$15')})
       ON CONFLICT (slug) DO UPDATE SET title = excluded.title, author = excluded.author, author_origin = excluded.author_origin, year = excluded.year,
         language = excluded.language, access = excluded.access, topics = excluded.topics, description = excluded.description,
         context = excluded.context, url = excluded.url, cover = excluded.cover, search = excluded.search
       RETURNING id`,
      [b.slug, b.title, b.author, b.authorOrigin, b.year, b.language, b.access, b.topics, b.description, b.context, b.url, b.cover,
        fold(b.title), fold(`${b.author} ${b.topics.join(' ')}`), fold(b.description)],
    );
    const id = rows[0]!.id;
    await linkCountries(c, 'book_countries', id, b.countries);
    await c.query('DELETE FROM book_chapters WHERE book_id = $1', [id]);
    const chapters = texts.get(b.slug)?.chapters ?? [];
    for (const [i, ch] of chapters.entries()) {
      await c.query('INSERT INTO book_chapters (book_id, position, title, body) VALUES ($1,$2,$3,$4)', [id, i + 1, ch.title, ch.body]);
    }
  }
}

/** Copy the content files into the database, but only when they changed since last time. */
export async function seed(): Promise<boolean> {
  const content = await loadContent();
  const hash = createHash('sha256').update(JSON.stringify([SEED_VERSION, content])).digest('hex');
  const [state] = await query<{ hash: string }>('SELECT hash FROM seed_state');
  if (state?.hash === hash) return false;
  await transaction(async (c) => {
    await c.query('LOCK TABLE seed_state IN EXCLUSIVE MODE'); // two servers starting together take turns
    await write(c, content);
    await c.query('INSERT INTO seed_state (hash) VALUES ($1) ON CONFLICT (id) DO UPDATE SET hash = excluded.hash', [hash]);
  });
  return true;
}
