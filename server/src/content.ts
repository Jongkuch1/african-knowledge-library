import { readFile, readdir } from 'node:fs/promises';
import { z } from 'zod';
import { ACCESS, KINDS, REGIONS, isOpenWiki } from '../../shared/types.ts';

const root = new URL('../../content/', import.meta.url);
const url = z.url({ protocol: /^https?$/ }).refine((v) => !isOpenWiki(v), 'Open wikis are not accepted as sources');
const source = z.strictObject({ title: z.string().min(1), publisher: z.string().min(1), url: url.nullable() });
const iso = z.string().regex(/^[A-Z]{2}$/);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const countrySchema = z.strictObject({
  iso, slug, name: z.string().min(1), officialName: z.string().min(1), region: z.enum(REGIONS), capital: z.string().min(1),
  areaKm2: z.int().positive(), population: z.int().positive().nullable(), populationNote: z.string().min(1),
  languages: z.string().min(1), currency: z.string().min(1), independenceDate: z.iso.date().nullable(),
  independenceFrom: z.string().min(1), summary: z.string().min(80),
  sections: z.array(z.strictObject({ heading: z.string().min(1), text: z.string().min(80) })).min(3),
  facts: z.array(z.strictObject({
    title: z.string().min(1), items: z.array(z.strictObject({ label: z.string().min(1), value: z.string().min(1) })).min(1),
  })),
  heritage: z.strictObject({
    total: z.int().min(0), sites: z.array(z.strictObject({ name: z.string().min(1), kind: z.enum(['cultural', 'natural', 'mixed']) })),
  }),
  events: z.array(z.strictObject({ year: z.int(), title: z.string().min(1), text: z.string().min(1) })).min(2),
  sources: z.array(source).min(1),
});

export const entrySchema = z.strictObject({
  kind: z.enum(KINDS), slug, title: z.string().min(1), countries: z.array(iso), startYear: z.int().nullable(), endYear: z.int().nullable(),
  summary: z.string().min(1), body: z.string().min(80), community: z.string().nullable(), custodians: z.string().nullable(),
  sources: z.array(source).min(1),
}).refine((e) => e.kind !== 'knowledge' || e.community, 'Community knowledge must name its community');

export const bookSchema = z.strictObject({
  slug, title: z.string().min(1), author: z.string().min(1), year: z.int(), language: z.string().min(1), access: z.enum(ACCESS),
  topics: z.array(z.string().min(1)).min(1), countries: z.array(iso), description: z.string().min(1), url,
  gutenbergId: z.int().nullable(), authorOrigin: z.enum(['African', 'Diaspora']).nullable(), context: z.string().nullable(),
  /** A picture of the cover or title page, from one of the sites the pages may load pictures from. */
  cover: z.string().regex(/^https:\/\/(covers\.openlibrary\.org|archive\.org|books\.google\.com)\//).nullable(),
});

const textSchema = z.strictObject({
  slug, chapters: z.array(z.strictObject({ title: z.string().min(1), body: z.string().min(1) })).min(1),
});

export type CountryFile = z.infer<typeof countrySchema>;
export type EntryFile = z.infer<typeof entrySchema>;
export type BookFile = z.infer<typeof bookSchema>;
export type TextFile = z.infer<typeof textSchema>;
export interface Content { countries: CountryFile[]; entries: EntryFile[]; books: BookFile[]; texts: TextFile[] }

async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(JSON.parse(await readFile(new URL(path, root), 'utf8')));
  if (!parsed.success) throw new Error(`content/${path}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

async function readFolder<T>(folder: string, schema: z.ZodType<T>): Promise<T[]> {
  const names = (await readdir(new URL(`${folder}/`, root))).filter((n) => n.endsWith('.json')).sort();
  return Promise.all(names.map((n) => readJson(`${folder}/${n}`, schema)));
}

function noDuplicates(what: string, values: string[]): void {
  const seen = new Set<string>();
  for (const v of values) {
    if (seen.has(v)) throw new Error(`Two ${what} use "${v}"`);
    seen.add(v);
  }
}

/** Read every content file and stop on the first mistake, before anything reaches the database. */
export async function loadContent(): Promise<Content> {
  const [countries, entries, books, texts] = await Promise.all([
    readFolder('countries', countrySchema),
    readJson('entries.json', z.array(entrySchema)),
    readJson('books.json', z.array(bookSchema)),
    readFolder('texts', textSchema),
  ]);
  noDuplicates('countries', countries.map((c) => c.iso));
  noDuplicates('entries', entries.map((e) => e.slug));
  noDuplicates('books', books.map((b) => b.slug));
  const known = new Set(countries.map((c) => c.iso));
  for (const item of [...entries, ...books]) {
    for (const code of item.countries) if (!known.has(code)) throw new Error(`"${item.title}" uses unknown country ${code}`);
  }
  const bySlug = new Map(books.map((b) => [b.slug, b]));
  for (const t of texts) {
    const book = bySlug.get(t.slug);
    if (!book) throw new Error(`Full text "${t.slug}" has no book`);
    if (book.access !== 'public-domain' && book.access !== 'open-licence') throw new Error(`"${book.title}" may not be hosted: ${book.access}`);
  }
  return { countries, entries, books, texts };
}
