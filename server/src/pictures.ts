// Finds real cover pictures for catalogue books that Open Library has no picture for.
import { setTimeout as wait } from 'node:timers/promises';
import { query } from './db.ts';
import { getJson, HEADERS } from './open-library.ts';

interface Numbers { key: string; isbn?: string[]; oclc?: string[]; ia?: string[] }
type GoogleAnswer = Record<string, { thumbnail_url?: string }>;

/** Google takes a list of book numbers in the address, so keep it short enough to send. */
const NUMBERS_AT_ONCE = 60;
/** A smaller file than this is an empty page, not a cover. */
const BLANK_BYTES = 1500;

const scanPicture = (id: string) => `https://archive.org/services/img/${id}`;

async function askGoogle(numbers: string[]): Promise<GoogleAnswer> {
  const res = await fetch(`https://books.google.com/books?jscmd=viewapi&callback=x&bibkeys=${numbers.join(',')}`, { headers: HEADERS, signal: AbortSignal.timeout(15_000) });
  const json = /^\s*x\((.*)\);?\s*$/s.exec(await res.text())?.[1];
  if (!res.ok || !json) throw new Error(`Google Books answered ${res.status} without a list of books`);
  return JSON.parse(json) as GoogleAnswer;
}

/** Some of Google's covers are a scan of an empty page. */
async function isBlank(id: string): Promise<boolean> {
  const res = await fetch(`https://books.google.com/books/content?id=${id}&printsec=frontcover&img=1&zoom=1`, { headers: HEADERS, signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return true;
  if (!res.ok) throw new Error(`Google Books answered ${res.status} for a cover`);
  return (await res.arrayBuffer()).byteLength < BLANK_BYTES;
}

/**
 * Look a book's ISBN and WorldCat numbers up on Google Books, then fall back to its scan on the Internet Archive.
 * Library of Congress numbers are left out because Google files some of them under another book.
 * Books without a picture are not in the answer.
 */
export async function findPictures(keys: string[]): Promise<Map<string, string>> {
  const params = new URLSearchParams({ q: `key:(${keys.map((k) => `"/works/${k}"`).join(' OR ')})`, limit: String(keys.length), fields: 'key,isbn,oclc,ia' });
  const { docs } = await getJson<{ docs: Numbers[] }>(`https://openlibrary.org/search.json?${params}`);
  const books = docs.map((d) => ({
    key: d.key.replace('/works/', ''),
    numbers: [...(d.isbn ?? []).slice(0, 8).map((n) => `ISBN:${n}`), ...(d.oclc ?? []).slice(0, 4).map((n) => `OCLC:${n}`)].filter((n) => /^\w+:[\dX]+$/.test(n)),
    scan: d.ia?.find((id) => /^[A-Za-z0-9][\w.-]*$/.test(id)),
  }));
  const all = books.flatMap((b) => b.numbers);
  const google: GoogleAnswer = {};
  for (let start = 0; start < all.length; start += NUMBERS_AT_ONCE) Object.assign(google, await askGoogle(all.slice(start, start + NUMBERS_AT_ONCE)));

  const pictures = new Map<string, string>();
  await Promise.all(books.map(async ({ key, numbers, scan }) => {
    const id = numbers.map((n) => /[?&]id=([\w-]+)/.exec(google[n]?.thumbnail_url ?? '')?.[1]).find(Boolean);
    if (id && !(await isBlank(id))) pictures.set(key, `https://books.google.com/books/content?id=${id}&printsec=frontcover&img=1&zoom=1&fife=w400-h600`);
    else if (scan) pictures.set(key, scanPicture(scan));
  }));
  return pictures;
}

/** A catalogue book's picture: null when nobody has looked for one yet, and empty when we looked and there is none. */
export const PICTURE_SQL = `CASE WHEN cover IS NOT NULL THEN 'https://covers.openlibrary.org/b/id/' || cover || '-M.jpg?default=false'
  WHEN scan <> '' THEN '${scanPicture('')}' || scan ELSE (SELECT url FROM catalogue_pictures p WHERE p.key = catalogue.key) END`;

async function look(keys: string[], from: typeof findPictures): Promise<void> {
  if (keys.length === 0) return;
  const found = await from(keys);
  await query('INSERT INTO catalogue_pictures (key, url) SELECT * FROM unnest($1::text[], $2::text[]) ON CONFLICT DO NOTHING', [keys, keys.map((k) => found.get(k) ?? '')]);
}

/** The pictures of these books, looked up now for the ones nobody has asked about before. */
export async function picturesOf(keys: string[], from: typeof findPictures = findPictures): Promise<Record<string, string>> {
  const read = () => query<{ key: string; picture: string | null }>(`SELECT key, ${PICTURE_SQL} AS picture FROM catalogue WHERE key = ANY($1)`, [keys]);
  let books = await read();
  const unknown = books.filter((b) => b.picture === null).map((b) => b.key);
  if (unknown.length > 0) {
    try {
      await look(unknown, from);
      books = await read();
    } catch (error) {
      // Nothing is written down, so the next visitor asks again.
      console.error('Looking for covers failed:', (error as Error).message);
    }
  }
  return Object.fromEntries(books.flatMap((b) => (b.picture ? [[b.key, b.picture]] : [])));
}

const AT_ONCE = 40;
const EVERY_MS = 30_000;
const PAUSE_MS = 15 * 60_000;

/** Work through the books without a picture while the server is awake, the ones people see first before the rest. */
export async function keepFindingPictures(): Promise<void> {
  let queue: string[] = [];
  while (true) {
    let pause = EVERY_MS;
    try {
      if (queue.length === 0) {
        queue = (await query<{ key: string }>(
          `SELECT key FROM catalogue c WHERE cover IS NULL AND coalesce(scan, '') = '' AND NOT EXISTS (SELECT 1 FROM catalogue_pictures p WHERE p.key = c.key)
           ORDER BY african DESC, about DESC, editions DESC, id LIMIT 1000`,
        )).map((r) => r.key);
      }
      if (queue.length === 0) pause = PAUSE_MS;
      await look(queue.splice(0, AT_ONCE), findPictures);
    } catch (error) {
      console.error('Looking for covers failed, resting before the next try:', (error as Error).message);
      pause = PAUSE_MS;
    }
    await wait(pause, undefined, { ref: false });
  }
}
