// Downloads the public domain books that have a gutenbergId in content/books.json and saves them, split into
// chapters, in content/texts/. Books that are already there are skipped: npm run import:books [slug ...]
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { parse, type HTMLElement, NodeType } from 'node-html-parser';
import { loadContent } from '../server/src/content.ts';

// These stay as links to the original. The first three are built around their pictures, and the last two
// are raw scans without chapter headings.
const LINK_ONLY = new Set([14400, 15663, 78611, 7386, 7413]);

// Shabeeny's account fills two chapters of a longer book by the man who published it.
const ONLY_CHAPTERS: Record<number, RegExp> = { 22631: /TIMBUCTOO,$|^TIMBUCTOO TO HOUSA/ };

/** Longer chapters are cut at a paragraph, so no page is heavy to load on a phone. */
const MAX_LENGTH = 60_000;

const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'PRE', 'TR', 'DT', 'DD', 'CAPTION', 'FIGCAPTION']);
const CONTAINERS = 'p,h1,h2,h3,h4,h5,h6,li,pre,tr,dt,dd,div,table,ul,ol,dl,blockquote,section';
const SKIP_TITLES = /^(table of )?contents\b|^(list of )?illustrations\b|^transcriber|^footnotes?:?$|^advertisements?$/i;

function inlineText(node: HTMLElement): string {
  return node.childNodes.map((child) => {
    if (child.nodeType === NodeType.TEXT_NODE) return child.text.replace(/\s+/g, ' ');
    if (child.nodeType !== NodeType.ELEMENT_NODE) return '';
    const el = child as HTMLElement;
    if (el.tagName === 'BR') return '\n';
    return el.tagName === 'TD' || el.tagName === 'TH' ? `${inlineText(el)}  ` : inlineText(el);
  }).join('');
}

const tidy = (s: string) => s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();

/** Every piece of text in reading order, with the tag it came from. */
function* blocks(node: HTMLElement): Generator<{ tag: string; text: string }> {
  let loose = '';
  for (const child of node.childNodes) {
    if (child.nodeType === NodeType.TEXT_NODE) { loose += child.text.replace(/\s+/g, ' '); continue; }
    if (child.nodeType !== NodeType.ELEMENT_NODE) continue;
    const el = child as HTMLElement;
    const holdsBlocks = el.querySelector(CONTAINERS) !== null;
    if (!BLOCKS.has(el.tagName) && !holdsBlocks && !['DIV', 'BLOCKQUOTE', 'SECTION'].includes(el.tagName)) {
      loose += el.tagName === 'BR' ? '\n' : inlineText(el);
      continue;
    }
    if (tidy(loose)) yield { tag: 'P', text: tidy(loose) };
    loose = '';
    if (holdsBlocks && !/^H\d$/.test(el.tagName)) yield* blocks(el);
    else if (tidy(inlineText(el))) yield { tag: el.tagName, text: tidy(inlineText(el)) };
  }
  if (tidy(loose)) yield { tag: 'P', text: tidy(loose) };
}

export function splitChapters(html: string): { title: string; body: string }[] {
  const root = parse(html, { blockTextElements: { script: false, style: false } });
  for (const el of root.querySelectorAll('#pg-header, #pg-footer, .pg-boilerplate, script, style, .pagenum, .pageno, .pagenumber, .pb, .toc, img')) el.remove();
  const chapters: { title: string; parts: string[] }[] = [{ title: 'Opening pages', parts: [] }];
  let carried = ''; // "Part One" followed straight away by "Chapter 1" becomes one title
  for (const { tag, text } of blocks(root.querySelector('body') ?? root)) {
    const current = chapters.at(-1)!;
    if (tag === 'H2' || tag === 'H1') {
      const title = text.replace(/\n/g, ' ');
      if (/^i ?n ?d ?e ?x\b/i.test(title)) break; // page numbers mean nothing here, and search does the same job
      if (current.parts.length === 0 && chapters.length > 1) {
        carried = current.title;
        chapters.pop();
      }
      chapters.push({ title: carried ? `${carried}: ${title}` : title, parts: [] });
      carried = '';
    } else if (!/project gutenberg/i.test(text)) {
      current.parts.push(/^H\d$/.test(tag) ? `## ${text.replace(/\n/g, ' ')}` : text);
    }
  }
  return chapters.filter((c) => !SKIP_TITLES.test(c.title) && c.parts.join('').length > 200).flatMap(finish);
}

function finish({ title, parts }: { title: string; parts: string[] }): { title: string; body: string }[] {
  // "Chapter IV" says little, so it takes the heading right below it.
  if (/^(chap(ter|\.)? ?)?[ivxlc\d]+\.?$/i.test(title) && parts[0]?.startsWith('## ')) title = `${title.replace(/\.$/, '')}. ${parts.shift()!.slice(3)}`;
  const pages: string[][] = [[]];
  let length = 0;
  for (const part of parts) {
    if (length > 0 && length + part.length > MAX_LENGTH) {
      pages.push([]);
      length = 0;
    }
    pages.at(-1)!.push(part);
    length += part.length;
  }
  return pages.map((page, i) => ({ title: title.slice(0, 200) + (i > 0 ? ` (continued ${i})` : ''), body: page.join('\n\n') }));
}

const wanted = process.argv.slice(2);
const { books } = await loadContent();
for (const book of books) {
  if (book.gutenbergId === null || book.access !== 'public-domain' || LINK_ONLY.has(book.gutenbergId)) continue;
  if (wanted.length > 0 && !wanted.includes(book.slug)) continue;
  const file = new URL(`../content/texts/${book.slug}.json`, import.meta.url);
  if (existsSync(file) && !wanted.includes(book.slug)) continue;
  const id = book.gutenbergId;
  const res = await fetch(`https://www.gutenberg.org/cache/epub/${id}/pg${id}-images.html`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Project Gutenberg answered ${res.status} for ${book.title}`);
  const only = ONLY_CHAPTERS[id];
  const chapters = splitChapters(await res.text()).filter((c) => !only || only.test(c.title.replace(/ \(continued \d+\)$/, '')));
  if (chapters.length === 0) throw new Error(`No chapters found in ${book.title}`);
  await writeFile(file, `${JSON.stringify({ slug: book.slug, chapters }, null, 1)}\n`);
  console.log(`${book.title}: ${chapters.length} parts`);
  await wait(1000); // Project Gutenberg asks robots to go slowly
}
