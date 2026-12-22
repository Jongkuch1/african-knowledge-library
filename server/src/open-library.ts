// Asks Open Library for books about Africa and turns its records into catalogue rows.
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import type { CatalogueRow } from './catalogue.ts';
import { HttpError } from './http.ts';
import { fold } from './text.ts';

export const PAGE = 200;

export interface Doc {
  key: string; title?: string; author_name?: string[]; first_publish_year?: number; cover_i?: number;
  ebook_access?: string; language?: string[]; edition_count?: number;
}

/** The names a country had in library records over the years. */
export const SUBJECTS: Record<string, string[]> = {
  DZ: ['algeria'], AO: ['angola'], BJ: ['benin', 'dahomey'], BW: ['botswana', 'bechuanaland'], BF: ['burkina faso', 'upper volta'], BI: ['burundi'],
  CV: ['cape verde', 'cabo verde'], CM: ['cameroon', 'cameroun'], CF: ['central african republic', 'ubangi-shari'], TD: ['chad'],
  KM: ['comoros', 'comoro islands'], CG: ['congo (brazzaville)'], CD: ['congo (democratic republic)', 'zaire', 'belgian congo'],
  CI: ['ivory coast', "cote d'ivoire"], DJ: ['djibouti', 'french somaliland'], EG: ['egypt'], GQ: ['equatorial guinea'], ER: ['eritrea'],
  SZ: ['swaziland', 'eswatini'], ET: ['ethiopia', 'abyssinia'], GA: ['gabon'], GM: ['gambia'], GH: ['ghana', 'gold coast'], GN: ['guinea', 'french guinea'],
  GW: ['guinea-bissau', 'portuguese guinea'], KE: ['kenya'], LS: ['lesotho', 'basutoland'], LR: ['liberia'], LY: ['libya'], MG: ['madagascar'],
  MW: ['malawi', 'nyasaland'], ML: ['mali', 'timbuktu'], MR: ['mauritania'], MU: ['mauritius'], MA: ['morocco'], MZ: ['mozambique'],
  NA: ['namibia', 'south west africa'], NE: ['niger'], NG: ['nigeria', 'biafra'], RW: ['rwanda'], ST: ['sao tome and principe', 'sao tome'],
  SN: ['senegal'], SC: ['seychelles'], SL: ['sierra leone'], SO: ['somalia', 'somaliland'], ZA: ['south africa'],
  SS: ['south sudan', 'southern sudan'], SD: ['sudan'], TZ: ['tanzania', 'tanganyika', 'zanzibar'], TG: ['togo', 'togoland'], TN: ['tunisia'],
  UG: ['uganda'], ZM: ['zambia', 'northern rhodesia'], ZW: ['zimbabwe', 'southern rhodesia'],
};
/** Words that share a name with an African country and mean something else. */
const EXCEPT: Record<string, string[]> = { GN: ['papua', 'new guinea', 'guinea pigs', 'bissau', 'equatorial'], TD: ['science fiction', 'christian life', 'navy seals', 'juvenile fiction'] };
const GENERAL = ['africa', 'african literature', 'african authors'];
/** These sell reports made by a machine, one for each country and product. */
const REPORT_MILLS = /\bparker\b.*philip|philip m\. parker|icon group|international business publications|ibp,? (inc|usa)|global investment|countrywatch|country watch/i;

/** Shop listings such as "Things Fall Apart by Achebe, Chinua Paperback". */
const SHOP_TITLE = /\bby .+ (paperback|hardcover)$/i;

/** Books about a person, a dog or a saint called Chad or Togo, others filed by mistake, and one comic made of racist caricatures. */
const LEAVE_OUT = new Set([
  'the truth about guys', 'the four minsters round the wrekin', 'seal of god', 'the great serum race', 'admiral togo', 'three military leaders',
  'fundamentals of hearing', "kitten's day out", 'the moon is a harsh mistress', 'the cat who walks through walls', 'tintin au congo', 'tintin in the congo',
]);

/** One page of Open Library's search. It answers slowly and drops connections at times, so ask again before giving up. */
export async function ask(q: string, page: number, options: { sort?: string; attempts?: number } = {}): Promise<{ n: number; docs: Doc[] }> {
  const params = new URLSearchParams({
    q, limit: String(PAGE), page: String(page), fields: 'key,title,author_name,first_publish_year,cover_i,ebook_access,language,edition_count',
  });
  if (options.sort) params.set('sort', options.sort);
  for (let attempt = 1; attempt <= (options.attempts ?? 3); attempt++) {
    try {
      const res = await fetch(`https://openlibrary.org/search.json?${params}`, {
        headers: { 'User-Agent': 'african-library-catalogue/1.0' }, signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { numFound: number; docs: Doc[] };
        await wait(600);
        return { n: data.numFound, docs: data.docs };
      }
      console.log(`Open Library answered ${res.status} for ${q}, page ${page}`);
    } catch { /* the connection dropped; try again */ }
    await wait(1000 * attempt);
  }
  throw new Error(`Open Library didn't answer for ${q}, page ${page}`);
}

const field = (name: 'subject' | 'place', words: string[]) => `(${words.map((w) => `${name}:"${w}"`).join(' OR ')})`;
/** Ask a server that drops connections at times, and try again before giving up. */
async function getJson<T>(url: string): Promise<T> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'african-library-catalogue/1.0' }, signal: AbortSignal.timeout(10_000) });
      if (res.ok) return (await res.json()) as T;
    } catch { /* the connection dropped; try again */ }
    await wait(400 * attempt);
  }
  throw new HttpError(502, "The book didn't open this time. Try again in a moment.");
}

const longWords = (text: string): string[] => fold(text).toLowerCase().match(/\p{L}{4,}/gu) ?? [];

/** Open Library sometimes points at the wrong scan, or at one that is only lent out. Ask the Internet Archive what it really is. */
async function isFreeCopy(scan: string, title: string): Promise<boolean> {
  const { result } = await getJson<{ result?: Record<string, string | string[]> }>(`https://archive.org/metadata/${scan}/metadata`);
  if (!result || result['access-restricted-item'] === 'true' || result.mediatype !== 'texts') return false;
  const words = longWords(title);
  const scanTitle = longWords([result.title ?? ''].flat().join(' '));
  return words.length === 0 || words.some((w) => scanTitle.includes(w));
}

/** The free scan of a book on the Internet Archive, or null when it has none. */
export async function findScan(key: string, title: string): Promise<string | null> {
  const params = new URLSearchParams({
    q: `key:/works/${key} AND ebook_access:public`, limit: '1', fields: 'key,ia,editions,editions.ebook_access,editions.ia',
  });
  const { docs } = await getJson<{ docs: { ia?: string[]; editions?: { docs: { ebook_access?: string; ia?: string[] }[] } }[] }>(`https://openlibrary.org/search.json?${params}`);
  const editions = docs[0]?.editions?.docs.filter((e) => e.ebook_access === 'public').flatMap((e) => e.ia ?? []) ?? [];
  // Newer names with four zeros, "bwb_" or "isbn_" are mostly books on loan, so they come last.
  const rest = (docs[0]?.ia ?? []).toSorted((a, b) => Number(/0000|^bwb_|^isbn_/.test(a)) - Number(/0000|^bwb_|^isbn_/.test(b)));
  const candidates = [...new Set([...editions, ...rest])].filter((id) => /^[\w.-]+$/.test(id)).slice(0, 8);
  const free = await Promise.all(candidates.map((id) => isFreeCopy(id, title)));
  return candidates.find((_, at) => free[at]) ?? null;
}

const quote = (words: string) => `"${words.replaceAll('"', '')}"`;

export function countryQueries(iso: string): { about: string; setting: string } {
  const words = SUBJECTS[iso]!;
  const not = (EXCEPT[iso] ?? []).map((w) => ` AND NOT subject:"${w}" AND NOT place:"${w}"`).join('');
  return { about: field('subject', words) + not, setting: `${field('place', words)} AND NOT ${field('subject', words)}${not}` };
}
export const GENERAL_QUERY = field('subject', GENERAL);
export const writerQuery = (name: string) => `author:${quote(name)}`;

/** Writers whose books come first in the catalogue. */
export const WRITERS = (await readFile(new URL('../../content/african-writers.txt', import.meta.url), 'utf8')).split('\n').filter(Boolean);
const writers = new Set(WRITERS.map((w) => fold(w).toLowerCase()));
const isAfrican = (names: string[]) => names.some((n) => writers.has(fold(n).toLowerCase()));

/** "Djebar, Assia" becomes "Assia Djebar", and a writer listed under both spellings is named once. */
function tidyNames(names: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of names) {
    const clean = raw.trim().replace(/\s+/g, ' ').replace(/(\p{L}{3,}|\))\.$/u, '$1');
    const [last, first, ...rest] = clean.split(/,\s*/);
    const flip = first && rest.length === 0 && !/^(inc|ltd|llc|jr|sr|co|ii|iii)\b/i.test(first);
    const name = flip ? `${first} ${last}` : clean;
    const id = fold(name).toLowerCase();
    if (!seen.has(id)) seen.set(id, name);
  }
  return [...seen.values()];
}

/** Turn an Open Library record into a catalogue row, or null when it doesn't belong here. */
export function toRow(doc: Doc, iso: string | null, about: 0 | 1): CatalogueRow | null {
  const authors = tidyNames(doc.author_name ?? []);
  if (!doc.title || authors.length === 0 || REPORT_MILLS.test(authors.join('; '))) return null;
  if (LEAVE_OUT.has(doc.title.trim().toLowerCase()) || authors.includes('Kate Klimo')) return null;
  if (SHOP_TITLE.test(doc.title)) return null;
  // Library records often say 1900 when nobody knew the year.
  const year = doc.first_publish_year && doc.first_publish_year !== 1900 && doc.first_publish_year >= 1450 && doc.first_publish_year <= new Date().getFullYear() ? doc.first_publish_year : null;
  const access = doc.ebook_access === 'public' ? 'read' : doc.ebook_access === 'borrowable' ? 'borrow' : 'find';
  const author = authors.length > 3 ? `${authors.slice(0, 3).join(', ')} and others` : authors.join(', ');
  return [
    doc.key.replace('/works/', ''), doc.title.trim().slice(0, 240), author.slice(0, 200), year, doc.cover_i && doc.cover_i > 0 ? doc.cover_i : null,
    access, isAfrican(authors) ? 1 : 0, about, doc.edition_count ?? 1, (doc.language ?? []).slice(0, 12), iso ? [iso] : [],
  ];
}
