// Collects every book Open Library files under Africa or one of its 54 countries, and writes content/catalogue.ndjson.gz.
// npm run build:catalogue    (takes about half an hour the first time; answers are kept in .cache, so a stopped run carries on)
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import type { CatalogueRow } from '../server/src/catalogue.ts';
import { ask, countryQueries, findScans, GENERAL_QUERY, PAGE, SUBJECTS, toRow, type Doc } from '../server/src/open-library.ts';
import { fold } from '../server/src/text.ts';

const CACHE = new URL('../.cache/open-library/', import.meta.url);
await mkdir(CACHE, { recursive: true });

async function* books(name: string, q: string, maxPages: number): AsyncGenerator<Doc> {
  for (let page = 1; page <= maxPages; page++) {
    const file = new URL(`${name}-${String(page).padStart(3, '0')}.json`, CACHE);
    let data: { n: number; docs: Doc[] };
    if (existsSync(file)) data = JSON.parse(await readFile(file, 'utf8'));
    else {
      data = await ask(q, page, { attempts: 15 });
      await writeFile(file, JSON.stringify(data));
    }
    if (page === 1) console.log(`${name}: ${data.n}`);
    yield* data.docs;
    if (page * PAGE >= data.n) return;
  }
}

const found = new Map<string, CatalogueRow>();
function add(doc: Doc, iso: string | null, about: 0 | 1) {
  const known = found.get(doc.key);
  if (known) {
    if (iso && !known[10].includes(iso)) known[10].push(iso);
    return;
  }
  const row = toRow(doc, iso, about);
  if (row) found.set(doc.key, row);
}

// Books whose subject is the country, then books only tied to it as a place, then Africa as a whole.
for (const iso of Object.keys(SUBJECTS)) {
  const { about, setting } = countryQueries(iso);
  for await (const doc of books(iso, about, 200)) add(doc, iso, 1);
  for await (const doc of books(`${iso}-place`, setting, 15)) add(doc, iso, 0);
}
for await (const doc of books('africa', GENERAL_QUERY, 300)) add(doc, null, 1);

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

// Look for the free scan of every book marked free. The ones without a free copy are only lent.
const free = rows.filter((r) => r[5] === 'read');
async function addScans(start: number) {
  const some = free.slice(start, start + 40);
  const file = new URL(`scans-${some[0]![0]}-${some.length}.json`, CACHE);
  for (let attempt = 1; !existsSync(file); attempt++) {
    try {
      await writeFile(file, JSON.stringify([...await findScans(some.map((r) => ({ key: r[0], title: r[1], year: r[3] })))]));
    } catch (error) {
      if (attempt === 10) throw error;
    }
  }
  const scans = new Map<string, string>(JSON.parse(await readFile(file, 'utf8')));
  for (const row of some) {
    row[11] = scans.get(row[0]) ?? '';
    if (row[11] === '') row[5] = 'borrow';
  }
}
const starts = Array.from({ length: Math.ceil(free.length / 40) }, (_, i) => i * 40);
await Promise.all([1, 2, 3].map(async () => {
  for (let start = starts.shift(); start !== undefined; start = starts.shift()) await addScans(start);
}));
await writeFile(new URL('../content/catalogue.ndjson.gz', import.meta.url), gzipSync(rows.map((r) => JSON.stringify(r)).join('\n'), { level: 9 }));
console.log(`Saved ${rows.length} books. ${rows.filter((r) => r[4]).length} have a cover, ${rows.filter((r) => r[5] === 'read').length} are free to read, ${rows.filter((r) => r[5] === 'borrow').length} can be borrowed online, ${rows.filter((r) => r[6]).length} are by writers on our list.`);
