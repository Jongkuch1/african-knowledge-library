import { gunzipSync } from 'node:zlib';
import type { BookPages } from '../../shared/types.ts';
import { HttpError } from './http.ts';

/** The words of one scanned book, page by page, as the Internet Archive's computers read them. */
export interface BookText { pages: { image: string; text: string[] }[] }
export type Download = (url: string, maxBytes: number) => Promise<Buffer>;

const MB = 1024 * 1024;
const AT_A_TIME = 10;

async function download(url: string, maxBytes: number): Promise<Buffer> {
  const res = await fetch(url, { headers: { 'User-Agent': 'african-library-catalogue/1.0' }, signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  if (Number(res.headers.get('content-length') ?? 0) > maxBytes) throw new Error(`${url} is too big`);
  return Buffer.from(await res.arrayBuffer());
}

/* Tidying. The words themselves are never changed. */

const letters = (line: string) => line.toLowerCase().replace(/[^\p{L}]/gu, '');

/** How much two lines look alike, from 0 to 1, so a title at the top of a page is known even when some letters were misread. */
function alike(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const pairs = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) pairs.set(a.slice(i, i + 2), (pairs.get(a.slice(i, i + 2)) ?? 0) + 1);
  let same = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const left = pairs.get(b.slice(i, i + 2)) ?? 0;
    if (left > 0) { same++; pairs.set(b.slice(i, i + 2), left - 1); }
  }
  return (2 * same) / (a.length + b.length - 2);
}

const isNumber = (line: string) => /^[\s\W]*(\d{1,4}|[ivxlc]{1,7})[\s\W]*$/i.test(line);

/** Printed page numbers, and the title that is printed again at the top of every page. The first time a title is printed stays. */
function withoutHeaders(pages: string[][]): string[][] {
  const count = new Map<string, number>();
  const top = (lines: string[]) => lines.slice(0, 2).filter((l) => l.length < 80 && !isNumber(l));
  for (const lines of pages) for (const l of top(lines)) if (letters(l).length > 3) count.set(letters(l), (count.get(letters(l)) ?? 0) + 1);
  const titles = [...count].filter(([, n]) => n >= 4).map(([t]) => t);
  const seen = new Set<string>();
  return pages.map((lines) => {
    return lines.filter((line, i) => {
      if (isNumber(line) && (i < 2 || i === lines.length - 1)) return false;
      if (i > 1 || line.length >= 80) return true;
      const title = titles.find((t) => alike(t, letters(line)) > 0.6);
      if (title === undefined) return true;
      if (seen.has(title)) return false;
      seen.add(title);
      return true;
    });
  });
}

/** Put words back together that were cut at the end of a line: "gesticu- lating". A real hyphen stays when the book uses it elsewhere. */
function joinCutWords(pages: string[][]): string[][] {
  const all = pages.flat().join(' ');
  const words = new Set(all.toLowerCase().match(/\p{L}+(?:-\p{L}+)*/gu));
  return pages.map((lines) => lines.map((line) => line.replace(/(\p{L}+)- (\p{Ll}+)/gu, (_, a: string, b: string) =>
    !words.has((a + b).toLowerCase()) && words.has(`${a}-${b}`.toLowerCase()) ? `${a}-${b}` : a + b)));
}

/** Google stamps its scans at the bottom of each page. */
const STAMP = /^(digiti[sz]ed by|google|by google)\b.{0,16}$/i;
/** Maps, stains and tables printed sideways come out as a pile of loose letters. The picture shows what they are. */
function isNoise(lines: string[]): boolean {
  const lengths = lines.map((l) => l.length).sort((a, b) => a - b);
  return lines.length >= 5 && lengths[Math.floor(lines.length / 2)]! < 7;
}

/** The first pages of a scan can be a notice from whoever scanned it. It isn't part of the book. */
const isScanNotice = (lines: string[]) => /google|digiti[sz]ed by the internet archive/i.test(lines.join(' '));

export function tidy(raw: string[]): string[][] {
  const pages = raw.map((page) => page.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line && !STAMP.test(line)))
    .map((lines, i) => (isNoise(lines) || (i < 12 && isScanNotice(lines)) ? [] : lines));
  return joinPages(joinCutWords(withoutHeaders(pages)));
}

/** A word cut by the end of a page goes whole onto the page where it starts. */
export function joinPages(pages: string[][]): string[][] {
  for (let i = 0; i < pages.length - 1; i++) {
    const end = /^(.*\p{L})-$/su.exec(pages[i]!.at(-1) ?? '');
    const start = /^(\p{Ll}+\S*)\s*(.*)$/su.exec(pages[i + 1]![0] ?? '');
    if (!end || !start) continue;
    pages[i]!.splice(-1, 1, end[1]! + start[1]!);
    pages[i + 1]!.splice(0, 1, ...(start[2] ? [start[2]] : []));
  }
  return pages;
}

/* Reading the Archive's files. */

/** The newer scans: one file with all the words, and one that says where each page starts and ends. */
export function splitPages(text: string, index: number[][]): string[] {
  // The places are counted in whole characters. JavaScript counts a few rare ones, such as old scripts, as two.
  const chars = /[\ud800-\udbff]/.test(text) ? Array.from(text) : null;
  return index.map(([start, end]) => (chars ? chars.slice(start, end).join('') : text.slice(start, end)));
}

interface PageNumber { leafNum: number; pageNumber: string }

/**
 * Pictures are asked for by leaf. Some books have a leaf before the first page of text and some don't, so
 * compare the printed page numbers with the words to see how far apart the two are.
 */
export function firstLeaf(pages: string[], numbers: PageNumber[]): number | null {
  const printed = numbers.filter((n) => /^\d{1,4}$/.test(n.pageNumber));
  let best = { first: 0, found: 0 };
  for (let first = -1; first <= 4; first++) {
    const found = printed.filter((n) => {
      const lines = (pages[n.leafNum - first] ?? '').trim().split('\n');
      return [lines[0], lines[1], lines.at(-1)].some((l) => l !== undefined && l.length < 80 && l.split(/\s+/).includes(n.pageNumber));
    }).length;
    if (found > best.found) best = { first, found };
  }
  return best.found >= 3 ? best.first : null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (xml: string) => xml.replace(/<[^>]*>/g, '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec: string, hex: string, name: string) =>
  dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[name] ?? all);

/** The older scans have one big file with the place of every word on the page. */
export function pagesFromXml(xml: string): string[] {
  return xml.split('<OBJECT').slice(1).map((page) => page.split('<PARAGRAPH').slice(1)
    .map((p) => p.split('<LINE').slice(1).map((line) => [...line.matchAll(/<WORD[^>]*>(.*?)<\/WORD>/gs)].map((w) => plain(w[1]!).trim()).join(' ')).join(' ')).join('\n'));
}

interface Files { server?: string; d1?: string; d2?: string; dir?: string; files?: { name: string }[]; metadata?: { imagecount?: string } }

export async function readScan(scan: string, get: Download = download): Promise<BookText> {
  const about = JSON.parse((await get(`https://archive.org/metadata/${scan}`, 20 * MB)).toString('utf8')) as Files;
  const names = new Set(about.files?.map((f) => f.name));
  const servers = [...new Set([about.server, about.d1, about.d2])].filter((s) => s !== undefined && /^[\w-]+(\.[\w-]+)*\.archive\.org$/.test(s));
  /** Each book is on two servers. When one is down the other has it. */
  async function file(end: string, maxBytes: number): Promise<Buffer | null> {
    const name = `${scan}${end}`;
    if (!names.has(name)) return null;
    for (const server of servers) {
      try {
        const body = await get(`https://${server}${about.dir}/${encodeURIComponent(name)}`, maxBytes);
        return end.endsWith('.gz') ? gunzipSync(body, { maxOutputLength: 40 * MB }) : body;
      } catch { /* try the next one */ }
    }
    return get(`https://archive.org/download/${scan}/${encodeURIComponent(name)}`, maxBytes).then((body) => (end.endsWith('.gz') ? gunzipSync(body, { maxOutputLength: 40 * MB }) : body));
  }

  const [text, index, numbers] = await Promise.all([
    file('_hocr_searchtext.txt.gz', 10 * MB), file('_hocr_pageindex.json.gz', 2 * MB), file('_page_numbers.json', 5 * MB).catch(() => null),
  ]);
  let raw: string[] = [];
  if (text && index) {
    raw = splitPages(text.toString('utf8'), JSON.parse(index.toString('utf8')) as number[][]);
  } else {
    // A few very big books are left as pictures, because their file wouldn't fit in the server's memory.
    const xml = await file('_djvu.xml', 25 * MB).catch(() => null);
    if (xml) raw = pagesFromXml(xml.toString('utf8'));
  }
  const first = numbers ? firstLeaf(raw, (JSON.parse(numbers.toString('utf8')) as { pages: PageNumber[] }).pages) : null;
  const total = raw.length || Number(about.metadata?.imagecount ?? 0);
  if (total === 0) throw new HttpError(404, "We couldn't open the pages of this book.");
  const words = tidy(raw);
  return { pages: Array.from({ length: total }, (_, i) => ({ image: first === null ? `n${i}` : `leaf${i + first}`, text: words[i] ?? [] })) };
}

/** The last books that were opened stay in memory, so turning a page is quick. Newest last. */
const KEEP = 12;
const kept = new Map<string, Promise<BookText>>();
export function bookText(scan: string, get?: Download): Promise<BookText> {
  const known = kept.get(scan);
  const book = known ?? readScan(scan, get);
  kept.delete(scan);
  kept.set(scan, book);
  if (!known) book.catch(() => { if (kept.get(scan) === book) kept.delete(scan); });
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return book;
}

/** Ten pages of a book, starting at the page asked for. */
export async function bookPages(scan: string, from: number | undefined, get?: Download): Promise<Pick<BookPages, 'scan' | 'total' | 'from' | 'firstWords' | 'pages'>> {
  const { pages } = await bookText(scan, get);
  const firstWords = pages.findIndex((p) => p.text.join(' ').length > 40) + 1;
  const start = Math.min(Math.max(from ?? firstWords, 1), pages.length);
  return { scan, total: pages.length, from: start, firstWords, pages: pages.slice(start - 1, start - 1 + AT_A_TIME) };
}
