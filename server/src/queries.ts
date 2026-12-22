import type { BookCard, CountryCard, CountryRef, EntryCard } from '../../shared/types.ts';
import { query } from './db.ts';

const countriesOf = (table: string, column: string, id: string) => `
  COALESCE((SELECT json_agg(json_build_object('iso', c.iso, 'slug', c.slug, 'name', c.name) ORDER BY c.name)
            FROM ${table} l JOIN countries c ON c.iso = l.iso WHERE l.${column} = ${id}), '[]')`;

export const ENTRY_COLUMNS = `e.slug, e.kind, e.title, e.summary, e.start_year AS "startYear", e.end_year AS "endYear", e.community, e.origin,
  ${countriesOf('entry_countries', 'entry_id', 'e.id')} AS countries`;

export const BOOK_COLUMNS = `b.slug, b.title, b.author, b.year, b.language, b.access, b.topics, b.description, b.author_origin AS "authorOrigin", b.cover,
  (SELECT count(*) FROM book_chapters ch WHERE ch.book_id = b.id) AS chapters,
  ${countriesOf('book_countries', 'book_id', 'b.id')} AS countries`;

/** Public lists only ever show published entries. */
export function listEntries(filter: { kind?: string; iso?: string; region?: string }): Promise<EntryCard[]> {
  return query<EntryCard>(
    `SELECT ${ENTRY_COLUMNS} FROM entries e
     WHERE e.status = 'published'
       AND ($1::text IS NULL OR e.kind = $1)
       AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM entry_countries l WHERE l.entry_id = e.id AND l.iso = $2))
       AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM entry_countries l JOIN countries c ON c.iso = l.iso WHERE l.entry_id = e.id AND c.region = $3))
     ORDER BY e.start_year NULLS LAST, e.title`,
    [filter.kind ?? null, filter.iso ?? null, filter.region ?? null],
  );
}

export function listBooks(filter: { iso?: string; topic?: string; access?: string; origin?: string }): Promise<BookCard[]> {
  return query<BookCard>(
    `SELECT ${BOOK_COLUMNS} FROM books b
     WHERE ($1::text IS NULL OR EXISTS (SELECT 1 FROM book_countries l WHERE l.book_id = b.id AND l.iso = $1))
       AND ($2::text IS NULL OR $2 = ANY(b.topics))
       AND ($3::text IS NULL OR b.access = $3)
       AND ($4::text IS NULL OR b.author_origin = $4)
     ORDER BY (b.author_origin IS NULL), b.year, b.title`,
    [filter.iso ?? null, filter.topic ?? null, filter.access ?? null, filter.origin ?? null],
  );
}

/** "items" is everything the library holds on a country. It sets how thick the country's spine is on the shelf. */
export function listCountries(): Promise<CountryCard[]> {
  return query<CountryCard>(
    `SELECT c.iso, c.slug, c.name, c.region, c.capital,
       (SELECT count(*) FROM country_events ev WHERE ev.iso = c.iso)
       + (SELECT count(*) FROM entry_countries l JOIN entries e ON e.id = l.entry_id AND e.status = 'published' WHERE l.iso = c.iso)
       + (SELECT count(*) FROM book_countries l WHERE l.iso = c.iso) AS items
     FROM countries c ORDER BY c.name`,
  );
}

export const entryCountries = (id: number): Promise<CountryRef[]> =>
  query<CountryRef>('SELECT c.iso, c.slug, c.name FROM entry_countries l JOIN countries c ON c.iso = l.iso WHERE l.entry_id = $1 ORDER BY c.name', [id]);
