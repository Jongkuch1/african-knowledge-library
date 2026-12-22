// Collects every book Open Library files under Africa or one of its 54 countries, and writes content/catalogue.ndjson.gz.
// npm run build:catalogue    (takes about half an hour the first time; answers are kept in .cache, so a stopped run carries on)
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import type { CatalogueRow } from '../server/src/catalogue.ts';
import { fold } from '../server/src/text.ts';

interface Doc {
  key: string; title?: string; author_name?: string[]; first_publish_year?: number; cover_i?: number;
  ebook_access?: string; language?: string[]; edition_count?: number;
}

/** The names a country had in library records over the years. */
const SUBJECTS: Record<string, string[]> = {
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

/** Books about a person, a dog or a saint called Chad or Togo, others filed by mistake, and one comic made of racist caricatures. */
const LEAVE_OUT = new Set([
  'the truth about guys', 'the four minsters round the wrekin', 'seal of god', 'the great serum race', 'admiral togo', 'three military leaders',
  'fundamentals of hearing', "kitten's day out", 'the moon is a harsh mistress', 'the cat who walks through walls', 'tintin au congo', 'tintin in the congo',
]);

const PAGE = 200;
const CACHE = new URL('../.cache/open-library/', import.meta.url);
await mkdir(CACHE, { recursive: true });

async function ask(q: string, page: number): Promise<{ n: number; docs: Doc[] }> {
  const params = new URLSearchParams({
    q, limit: String(PAGE), page: String(page), fields: 'key,title,author_name,first_publish_year,cover_i,ebook_access,language,edition_count',
  });
  for (let attempt = 1; attempt <= 15; attempt++) {
    try {
      const res = await fetch(`https://openlibrary.org/search.json?${params}`, {
        headers: { 'User-Agent': 'african-library-catalogue/1.0' }, signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { numFound: number; docs: Doc[] };
        await wait(600);
        return { n: data.numFound, docs: data.docs };
      }
      console.log(`${res.status} for ${q}, page ${page}`);
    } catch { /* the connection dropped; try again */ }
    await wait(1000 * attempt);
  }
  throw new Error(`Open Library didn't answer for ${q}, page ${page}. Run this again to carry on.`);
}

async function* books(name: string, q: string, maxPages: number): AsyncGenerator<Doc> {
  for (let page = 1; page <= maxPages; page++) {
    const file = new URL(`${name}-${String(page).padStart(3, '0')}.json`, CACHE);
    let data: { n: number; docs: Doc[] };
    if (existsSync(file)) data = JSON.parse(await readFile(file, 'utf8'));
    else {
      data = await ask(q, page);
      await writeFile(file, JSON.stringify(data));
    }
    if (page === 1) console.log(`${name}: ${data.n}`);
    yield* data.docs;
    if (page * PAGE >= data.n) return;
  }
}

const field = (name: 'subject' | 'place', words: string[]) => `(${words.map((w) => `${name}:"${w}"`).join(' OR ')})`;
const writers = new Set((await readFile(new URL('../content/african-writers.txt', import.meta.url), 'utf8')).split('\n').filter(Boolean).map((w) => fold(w).toLowerCase()));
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

const found = new Map<string, CatalogueRow>();
function add(doc: Doc, iso: string | null, about: 0 | 1) {
  const known = found.get(doc.key);
  if (known) {
    if (iso && !known[10].includes(iso)) known[10].push(iso);
    return;
  }
  const authors = tidyNames(doc.author_name ?? []);
  if (!doc.title || authors.length === 0 || REPORT_MILLS.test(authors.join('; '))) return;
  if (LEAVE_OUT.has(doc.title.trim().toLowerCase()) || authors.includes('Kate Klimo')) return;
  // Library records often say 1900 when nobody knew the year.
  const year = doc.first_publish_year && doc.first_publish_year !== 1900 && doc.first_publish_year >= 1450 && doc.first_publish_year <= new Date().getFullYear() ? doc.first_publish_year : null;
  const access = doc.ebook_access === 'public' ? 'read' : doc.ebook_access === 'borrowable' ? 'borrow' : 'find';
  const author = authors.length > 3 ? `${authors.slice(0, 3).join(', ')} and others` : authors.join(', ');
  found.set(doc.key, [
    doc.key.replace('/works/', ''), doc.title.trim().slice(0, 240), author.slice(0, 200), year, doc.cover_i && doc.cover_i > 0 ? doc.cover_i : null,
    access, isAfrican(authors) ? 1 : 0, about, doc.edition_count ?? 1, (doc.language ?? []).slice(0, 12), iso ? [iso] : [],
  ]);
}

// Books whose subject is the country, then books only tied to it as a place, then Africa as a whole.
for (const [iso, words] of Object.entries(SUBJECTS)) {
  const not = (EXCEPT[iso] ?? []).map((w) => ` AND NOT subject:"${w}" AND NOT place:"${w}"`).join('');
  for await (const doc of books(iso, field('subject', words) + not, 200)) add(doc, iso, 1);
  for await (const doc of books(`${iso}-place`, `${field('place', words)} AND NOT ${field('subject', words)}${not}`, 15)) add(doc, iso, 0);
}
for await (const doc of books('africa', field('subject', GENERAL), 300)) add(doc, null, 1);

// The same book is sometimes listed twice. Keep the copy with more editions and join their countries.
const unique = new Map<string, CatalogueRow>();
for (const row of found.values()) {
  const id = `${fold(row[1]).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}|${fold(row[2]).toLowerCase()}`;
  const twin = unique.get(id);
  if (!twin) { unique.set(id, row); continue; }
  const [keep, drop] = twin[8] >= row[8] ? [twin, row] : [row, twin];
  keep[10] = [...new Set([...keep[10], ...drop[10]])];
  keep[4] ??= drop[4];
  unique.set(id, keep);
}
const rows = [...unique.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
await writeFile(new URL('../content/catalogue.ndjson.gz', import.meta.url), gzipSync(rows.map((r) => JSON.stringify(r)).join('\n'), { level: 9 }));
console.log(`Saved ${rows.length} books. ${rows.filter((r) => r[4]).length} have a cover, ${rows.filter((r) => r[5] === 'read').length} are free to read, ${rows.filter((r) => r[5] === 'borrow').length} can be borrowed online, ${rows.filter((r) => r[6]).length} are by writers on our list.`);
